import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const script = resolve(import.meta.dirname, 'proto-check.mjs');
const buf = resolve(process.cwd(), 'node_modules/.bin/buf');
const proto = 'proto/workshop/inventory/events/v1/events.proto';
const mirror = 'specs/001-inventory-app/contracts/events.proto';
const source = 'syntax = "proto3";\n\npackage workshop.inventory.events.v1;\n\nmessage EventEnvelope {\n  string event_id = 1;\n}\n';

function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'proto-check-'));
  const git = (...args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  git('init', '-q');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  mkdirSync(join(dir, 'proto/workshop/inventory/events/v1'), { recursive: true });
  mkdirSync(join(dir, 'specs/001-inventory-app/contracts'), { recursive: true });
  writeFileSync(join(dir, 'buf.yaml'), 'version: v2\nmodules:\n  - path: proto\nlint:\n  use:\n    - STANDARD\n');
  writeFileSync(join(dir, proto), source);
  writeFileSync(join(dir, mirror), source);
  spawnSync(buf, ['format', '-w'], { cwd: dir, stdio: 'inherit' });
  git('add', '.');
  git('commit', '-qm', 'initial');
  git('commit', '--allow-empty', '-qm', 'baseline');
  return { dir, git, run: (base) => spawnSync(process.execPath, [script, base], { cwd: dir, encoding: 'utf8', env: { ...process.env, PATH: `${resolve(process.cwd(), 'node_modules/.bin')}:${process.env.PATH}` } }) };
}

test('an unchanged contract passes', (t) => {
  const r = repo();
  t.after(() => rmSync(r.dir, { recursive: true, force: true }));
  const result = r.run('HEAD~1');
  if (result.status !== 0) throw new Error(result.stdout + result.stderr);
  if (!/proto:check: ok/.test(result.stdout)) throw new Error(result.stdout);
});

test('a breaking change fails', (t) => {
  const r = repo();
  t.after(() => rmSync(r.dir, { recursive: true, force: true }));
  writeFileSync(join(r.dir, proto), source.replace('string event_id = 1;', 'int32 event_id = 1;'));
  writeFileSync(join(r.dir, mirror), source.replace('string event_id = 1;', 'int32 event_id = 1;'));
  r.git('add', '.');
  r.git('commit', '-qm', 'breaking');
  const result = r.run('HEAD~1');
  if (result.status === 0) throw new Error('expected a breaking-change failure');
  if (!/breaking|breaking change/i.test(result.stdout + result.stderr)) throw new Error(result.stdout + result.stderr);
});

test('an unknown base is rejected', (t) => {
  const r = repo();
  t.after(() => rmSync(r.dir, { recursive: true, force: true }));
  const result = r.run('does-not-exist');
  if (result.status === 0) throw new Error('expected an unknown-base failure');
});

test('a pre-contract base is bootstrap, not a failure', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'proto-check-'));
  const git = (...args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  git('init', '-q');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  writeFileSync(join(dir, 'buf.yaml'), 'version: v2\nmodules:\n  - path: proto\n');
  git('add', '.');
  git('commit', '-qm', 'before contract');
  mkdirSync(join(dir, 'proto/workshop/inventory/events/v1'), { recursive: true });
  mkdirSync(join(dir, 'specs/001-inventory-app/contracts'), { recursive: true });
  writeFileSync(join(dir, proto), source);
  writeFileSync(join(dir, mirror), source);
  spawnSync(buf, ['format', '-w'], { cwd: dir, stdio: 'inherit' });
  git('add', '.');
  git('commit', '-qm', 'contract');
  const result = spawnSync(process.execPath, [script, 'HEAD~1'], { cwd: dir, encoding: 'utf8', env: { ...process.env, PATH: `${resolve(process.cwd(), 'node_modules/.bin')}:${process.env.PATH}` } });
  rmSync(dir, { recursive: true, force: true });
  if (result.status !== 0) throw new Error(result.stdout + result.stderr);
  if (!/nothing to compare/i.test(result.stdout)) throw new Error(result.stdout);
});
