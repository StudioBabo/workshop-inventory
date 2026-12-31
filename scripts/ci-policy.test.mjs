// Policy checks for .github/workflows (contracts/ci-cd.md, T006). The first half applies the
// policy to the committed workflows; the second half proves that each rule rejects a violation.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, test } from 'node:test';
import { parse, stringify } from 'yaml';
import { ciErrors, workflowErrors } from './ci-policy.mjs';

const root = resolve(import.meta.dirname, '..');
const workflows = join(root, '.github/workflows');
const ciPath = join(workflows, 'ci.yml');
const ci = existsSync(ciPath) ? readFileSync(ciPath, 'utf8') : '';

// What has landed decides which gates are required. The base workflow makes that one-way:
// a PR cannot delete the image job (or its script) and fall back to bootstrap.
function repositoryStage() {
  const base = spawnSync('git', ['show', 'origin/main:.github/workflows/ci.yml'], { cwd: root, encoding: 'utf8' });
  const e2e = join(root, 'e2e');
  return {
    imageRequired:
      existsSync(join(root, 'scripts/check-image.sh')) ||
      (base.status === 0 && 'image' in (parse(base.stdout)?.jobs ?? {})),
    hasBrowserTests: existsSync(e2e) && readdirSync(e2e, { recursive: true }).some((file) => /\.spec\.ts$/.test(file)),
  };
}

describe('committed workflows', () => {
  test('ci.yml exists and satisfies the gates of the current stage', () => {
    assert.notEqual(ci, '', '.github/workflows/ci.yml is missing');
    assert.deepEqual(ciErrors(ci, repositoryStage()), []);
  });

  test('every workflow satisfies the common rules', () => {
    const files = existsSync(workflows) ? readdirSync(workflows).filter((file) => /\.ya?ml$/.test(file)) : [];
    assert.notEqual(files.length, 0, 'no workflows found');
    for (const file of files) {
      assert.deepEqual(workflowErrors(readFileSync(join(workflows, file), 'utf8')), [], file);
    }
  });
});

const bootstrap = { imageRequired: false, hasBrowserTests: false };

// Changes the parsed workflow and returns the errors of `check`. Comments are lost by
// stringify, so version comments are put back; comment rules are tested on raw text.
function mutate(change, check = ciErrors, stage = bootstrap) {
  const workflow = parse(ci);
  assert.ok(workflow?.jobs, '.github/workflows/ci.yml is missing');
  change(workflow);
  const text = stringify(workflow, { lineWidth: 0 }).replace(/(uses: \S+@[0-9a-f]{40})$/gm, '$1 # v1.0.0');
  return check(text, stage);
}
const step = (job, pattern) => job.steps.find((s) => pattern.test(`${s.uses ?? ''}\n${s.run ?? ''}`));
const expectError = (errors, pattern) =>
  assert.ok(errors.some((error) => pattern.test(error)), `expected ${pattern} in ${JSON.stringify(errors)}`);

describe('common rules reject', () => {
  const cases = {
    'pull_request_target': [(w) => { w.on.pull_request_target = {}; }, /pull_request_target/],
    'workflow_run': [(w) => { w.on.workflow_run = {}; }, /workflow_run/],
    'an action pinned to a tag': [(w) => { step(w.jobs.proto, /checkout@/).uses = 'actions/checkout@v7'; }, /full commit SHA/],
    'an action pinned to a short SHA': [(w) => { step(w.jobs.proto, /checkout@/).uses = 'actions/checkout@3d3c42e'; }, /full commit SHA/],
    'persisted checkout credentials': [(w) => { delete step(w.jobs.verify, /checkout@/).with['persist-credentials']; }, /persist-credentials/],
    'inherited secrets': [(w) => { w.jobs.call = { uses: './.github/workflows/x.yml', secrets: 'inherit' }; }, /inherit/],
    'a self-hosted runner': [(w) => { w.jobs.proto['runs-on'] = ['self-hosted']; }, /hosted runner/],
    'missing default permissions': [(w) => { delete w.permissions; }, /permissions/],
    'broad default permissions': [(w) => { w.permissions = 'write-all'; }, /permissions/],
    'an expression in shell source': [(w) => { w.jobs.proto.steps.push({ run: 'echo ${{ github.head_ref }}' }); }, /interpolat/],
    'an expression in a github-script': [(w) => { w.jobs.proto.steps.push({ with: { script: '"${{ github.head_ref }}"' } }); }, /interpolat/],
    'an unquoted env input': [(w) => { w.jobs.proto.steps.push({ env: { REF: 'x' }, run: 'echo $REF' }); }, /quote/],
    'an unquoted braced env input': [(w) => { w.jobs.proto.steps.push({ env: { REF: 'x' }, run: 'echo "a" ${REF} "b"' }); }, /quote/],
    'an explicit cache action': [(w) => { w.jobs.proto.steps.push({ uses: `actions/cache@${'a'.repeat(40)}` }); }, /cache/],
    'the implicit npm cache': [(w) => { delete step(w.jobs.proto, /setup-node@/).with['package-manager-cache']; }, /cache/],
    'an explicit npm cache': [(w) => { step(w.jobs.proto, /setup-node@/).with.cache = 'npm'; }, /cache/],
  };
  for (const [name, [change, pattern]] of Object.entries(cases)) {
    test(name, () => expectError(mutate(change, workflowErrors), pattern));
  }

  test('a pinned action without its version comment', () => {
    expectError(workflowErrors(ci.replace(/ # v7\.0\.1$/m, '')), /version comment/);
  });
});

describe('ci.yml rules reject', () => {
  const cases = {
    'a pull request path filter': [(w) => { w.on.pull_request.paths = ['src/**']; }, /triggers/],
    'an extra trigger': [(w) => { w.on.workflow_dispatch = {}; }, /triggers/],
    'pushes to other branches': [(w) => { w.on.push.branches.push('dev'); }, /triggers/],
    'a missing gate': [(w) => { delete w.jobs.verify; }, /verify/],
    'a deploy job during bootstrap': [(w) => { w.jobs.deploy = structuredClone(w.jobs.proto); }, /deploy/],
    'job permissions': [(w) => { w.jobs.proto.permissions = { packages: 'write' }; }, /permissions/],
    'a deployment environment': [(w) => { w.jobs.proto.environment = 'production'; }, /environment/],
    'a secret': [(w) => { w.jobs.verify.env = { TOKEN: '${{ secrets.TOKEN }}' }; }, /secret/],
    'a bracketed secret': [(w) => { w.jobs.verify.env = { TOKEN: "${{ secrets['TOKEN'] }}" }; }, /secret/],
    'the job token': [(w) => { w.jobs.verify.env = { TOKEN: '${{ github.token }}' }; }, /secret/],
    'a bracketed job token': [(w) => { w.jobs.verify.env = { TOKEN: "${{ github['token'] }}" }; }, /secret/],
    'a conditional job': [(w) => { w.jobs.verify.if = 'false'; }, /skip/],
    'a conditional step': [(w) => { step(w.jobs.verify, /npm test/).if = 'false'; }, /skip/],
    'an ignored failure': [(w) => { step(w.jobs.verify, /npm test/)['continue-on-error'] = true; }, /skip/],
    'a job that waits for another': [(w) => { w.jobs.verify.needs = 'proto'; }, /skip/],
    'a replaced shell': [(w) => { step(w.jobs.verify, /npm test/).shell = 'true {0}'; }, /shell/],
    'a replaced default shell': [(w) => { w.defaults = { run: { shell: 'true {0}' } }; }, /shell/],
    'shallow history': [(w) => { delete step(w.jobs.proto, /checkout@/).with['fetch-depth']; }, /history/],
    'another checkout ref': [(w) => { step(w.jobs.proto, /checkout@/).with.ref = 'main'; }, /ref/],
    'a floating Node version': [(w) => { step(w.jobs.verify, /setup-node@/).with['node-version'] = '24'; }, /Node 24/],
    'an old Node version': [(w) => { step(w.jobs.verify, /setup-node@/).with['node-version'] = '24.14.0'; }, /Node 24/],
    'another npm version': [(w) => { step(w.jobs.proto, /npm install --global/).env.NPM_VERSION = '12.2.1'; }, /npm/],
    'npm without an integrity check': [(w) => {
      const install = step(w.jobs.proto, /npm install --global/);
      install.run = install.run.replace(/^.*sha512sum.*\n/m, '');
    }, /npm/],
    'npm install instead of npm ci': [(w) => { step(w.jobs.proto, /^\nnpm ci$/).run = 'npm install'; }, /npm ci/],
    'bypassed install scripts': [(w) => { step(w.jobs.verify, /^\nnpm ci$/).run = 'npm ci --dangerously-allow-all-scripts'; }, /npm ci/],
    'a weakened audit': [(w) => { step(w.jobs.verify, /npm audit/).run = 'npm audit --audit-level=high || true'; }, /npm audit/],
    'a missing policy run': [(w) => { step(w.jobs.verify, /node --test/).run = 'true'; }, /node --test/],
    'a wrong contract base': [(w) => { step(w.jobs.proto, /proto:check/).env.PROTO_BASE = 'origin/main'; }, /PROTO_BASE/],
    'an unused contract base': [(w) => { step(w.jobs.proto, /proto:check/).run = 'npm run proto:check'; }, /proto:check/],
  };
  for (const [name, [change, pattern]] of Object.entries(cases)) {
    test(name, () => expectError(mutate(change), pattern));
  }

  test('checks that run before dependencies are installed', () => {
    expectError(mutate((w) => { w.jobs.verify.steps.reverse(); }), /order/);
  });
});

describe('staged gates', () => {
  test('bootstrap passes without an image job', () => {
    assert.deepEqual(mutate(() => {}), []);
  });

  test('an image job is not accepted before its implementation lands', () => {
    expectError(mutate((w) => { w.jobs.image = structuredClone(w.jobs.proto); }), /image/);
  });

  test('a missing image job fails once image is required', () => {
    expectError(mutate(() => {}, ciErrors, { imageRequired: true, hasBrowserTests: false }), /image/);
  });

  const browser = { imageRequired: false, hasBrowserTests: true };
  const e2e = [{ run: 'npx playwright install --with-deps chromium webkit' }, { run: 'npm run e2e' }];

  test('browser suites must run in verify as soon as one lands', () => {
    expectError(mutate(() => {}, ciErrors, browser), /npm run e2e/);
  });

  test('browser suites run against the finished production build', () => {
    assert.deepEqual(mutate((w) => { w.jobs.verify.steps.push(...e2e); }, ciErrors, browser), []);
    expectError(mutate((w) => { w.jobs.verify.steps.splice(-1, 0, ...e2e); }, ciErrors, browser), /order/);
  });
});
