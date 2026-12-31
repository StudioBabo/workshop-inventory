// Event-contract gate, identical locally and in CI (contracts/ci-cd.md §Event-contract check).
// Usage: node scripts/proto-check.mjs [base-ref]   (default: origin/main)
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const IMPLEMENTATION = 'proto/workshop/inventory/events/v1/events.proto';
const CONTRACT = 'specs/001-inventory-app/contracts/events.proto';
const BUF = fileURLToPath(new URL('../node_modules/@bufbuild/buf/bin/buf', import.meta.url));

// Runs a command and returns its raw stdout; throws `message` plus the tool output on failure.
function run(message, command, args) {
  const result = spawnSync(command, args, { maxBuffer: 64 * 1024 * 1024 });
  if (result.error) throw new Error(`${message}: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`${message}\n${result.stdout}${result.stderr}`.trimEnd());
  return result.stdout;
}
const git = (message, ...args) => run(message, 'git', args);
const buf = (message, ...args) => run(message, process.execPath, [BUF, ...args]);

function check(ref) {
  const base = git(`unknown base ref: ${ref}`, 'rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`)
    .toString()
    .trim();

  buf('proto files are not buf-formatted', 'format', '--diff', '--exit-code');
  buf('proto lint failed', 'lint');
  if (!readFileSync(IMPLEMENTATION).equals(readFileSync(CONTRACT))) {
    throw new Error(`implementation and contract copies differ: change ${IMPLEMENTATION} and ${CONTRACT} together`);
  }

  const files = git('cannot list the base contract', 'ls-tree', '-r', '--name-only', base, '--', 'buf.yaml', 'proto')
    .toString()
    .split('\n')
    .filter(Boolean);
  if (!files.some((file) => file.endsWith('.proto'))) {
    return `no event contract at ${ref} yet, nothing to compare`;
  }

  const temp = mkdtempSync(join(tmpdir(), 'proto-base-'));
  try {
    for (const file of files) {
      mkdirSync(dirname(join(temp, file)), { recursive: true });
      writeFileSync(join(temp, file), git(`cannot read ${file} at ${ref}`, 'show', `${base}:${file}`));
    }
    buf(`contract has breaking changes vs ${ref}`, 'breaking', '--against', temp);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
  return `ok against ${ref}`;
}

try {
  console.log(`proto:check: ${check(process.argv[2] ?? 'origin/main')}`);
} catch (error) {
  console.error(`proto:check: ${error.message}`);
  process.exitCode = 1;
}
