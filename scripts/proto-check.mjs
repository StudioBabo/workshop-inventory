import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = process.cwd();
const localBuf = resolve(root, 'node_modules/.bin/buf');
const buf = process.env.BUF ?? (existsSync(localBuf) ? localBuf : 'buf');

function git(args) {
  return spawnSync('git', args, { cwd: root, encoding: 'utf8' });
}

function fail(message, output = '') {
  if (output) process.stderr.write(output);
  console.error(`proto:check: ${message}`);
  process.exit(1);
}

const base = process.argv[2] ?? 'origin/main';
const baseRev = git(['rev-parse', '--verify', '--end-of-options', `${base}^{commit}`]);
if (baseRev.status !== 0) fail(`unknown base ref: ${base}`);

const baseCommit = baseRev.stdout.trim();
const baseProtos = git(['ls-tree', '-r', '--name-only', baseCommit, '--', 'proto'])
  .stdout.split('\n').filter(Boolean);

if (baseProtos.length === 0) {
  console.log('No contract in base; nothing to compare.');
  process.exit(0);
}

const formatted = spawnSync(buf, ['format', '--diff', '--exit-code'], { cwd: root, encoding: 'utf8' });
if (formatted.status !== 0) {
  fail('proto files are not buf-formatted', `${formatted.stdout ?? ''}${formatted.stderr ?? ''}`);
}

const linted = spawnSync(buf, ['lint'], { cwd: root, encoding: 'utf8' });
if (linted.status !== 0) fail('proto lint failed', `${linted.stdout ?? ''}${linted.stderr ?? ''}`);

const impl = 'proto/workshop/inventory/events/v1/events.proto';
const mirror = 'specs/001-inventory-app/contracts/events.proto';
if (!existsSync(impl) || !existsSync(mirror)) fail('contract copy is missing');
try {
  execFileSync('cmp', [impl, mirror]);
} catch {
  fail('implementation and contract copies differ');
}

const temp = mkdtempSync(join(tmpdir(), 'proto-base-'));
try {
  const archive = execFileSync('git', ['archive', baseCommit], { cwd: root });
  execFileSync('tar', ['-xf', '-', '-C', temp], { input: archive });
  const breaking = spawnSync(buf, ['breaking', '--against', temp], { cwd: root, encoding: 'utf8' });
  if (breaking.status !== 0) {
    fail(`contract has breaking changes vs ${base}`, `${breaking.stdout ?? ''}${breaking.stderr ?? ''}`);
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}

console.log(`proto:check: ok against ${base} (${baseProtos.length} contract file(s))`);
