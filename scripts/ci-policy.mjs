// Rules for .github/workflows (contracts/ci-cd.md, T006). Each function returns a list of
// violations, empty when the workflow complies. Applied by ci-policy.test.mjs.
import { isDeepStrictEqual } from 'node:util';
import { isScalar, parseDocument, visit } from 'yaml';

const PROTO_BASE = "${{ github.event_name == 'push' && github.event.before || 'origin/main' }}";
const NPM_INSTALL = {
  env: {
    NPM_VERSION: '12.2.2',
    NPM_SHA512:
      '2a09606d9c9a71fee31fe147b8d46a56e0b3422f15848d9aec9f3b231e3716c3' +
      'd3b99a065a62175c6759b4150e03bf6fc0bf8825112a511573ba903b3ec41370',
  },
  run: `curl --fail --silent --show-error --location --proto '=https' --output "$RUNNER_TEMP/npm.tgz" "https://registry.npmjs.org/npm/-/npm-$NPM_VERSION.tgz"
echo "$NPM_SHA512  $RUNNER_TEMP/npm.tgz" | sha512sum --check --strict
npm install --global --ignore-scripts "$RUNNER_TEMP/npm.tgz"
test "$(npm --version)" = "$NPM_VERSION"`,
};
const PROTO_COMMANDS = ['npm ci', 'npm run proto:check -- "$PROTO_BASE"'];
const VERIFY_COMMANDS = [
  'npm ci',
  'npm audit --audit-level=high',
  'npm run lint',
  'node --test scripts/*.test.mjs',
  'npm test',
  'npm run build',
];
const BROWSER_COMMANDS = ['npx playwright install --with-deps chromium webkit', 'npm run e2e'];

const uses = (step, action) => typeof step.uses === 'string' && step.uses.startsWith(`${action}@`);
const command = (step) => (typeof step.run === 'string' ? step.run.trim() : undefined);
const jobsOf = (workflow) => Object.entries(workflow?.jobs ?? {});

/** Rules for every workflow in the repository. */
export function workflowErrors(text) {
  const document = parseDocument(text);
  if (document.errors.length > 0) return document.errors.map((error) => `invalid YAML: ${error.message}`);
  const workflow = document.toJS();
  const errors = [];

  for (const trigger of ['pull_request_target', 'workflow_run']) {
    if (JSON.stringify(workflow.on ?? null).includes(`"${trigger}"`)) errors.push(`${trigger} is not allowed`);
  }
  if (!isDeepStrictEqual(workflow.permissions, { contents: 'read' })) {
    errors.push('default permissions must be exactly contents: read');
  }

  visit(document, {
    Pair(_, { key, value }) {
      if (key?.value !== 'uses' || !isScalar(value) || String(value.value).startsWith('./')) return;
      if (!/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/.test(value.value)) {
        errors.push(`${value.value}: pin actions by full commit SHA`);
      } else if (!/^ v\d+\.\d+\.\d+$/.test(value.comment ?? '')) {
        errors.push(`${value.value}: add the version comment`);
      }
    },
  });

  for (const [name, job] of jobsOf(workflow)) {
    if (job.secrets === 'inherit') errors.push(`${name}: do not inherit secrets`);
    if (!job.uses && !/^(ubuntu|windows|macos)-[\w.-]+$/.test(job['runs-on'])) {
      errors.push(`${name}: use a fresh GitHub-hosted runner`);
    }
    for (const step of job.steps ?? []) {
      if (uses(step, 'actions/checkout') && step.with?.['persist-credentials'] !== false) {
        errors.push(`${name}: checkout needs persist-credentials: false`);
      }
      if (
        /^actions\/cache[/@]/.test(step.uses ?? '') ||
        (uses(step, 'actions/setup-node') && (step.with?.cache || step.with?.['package-manager-cache'] !== false))
      ) {
        errors.push(`${name}: dependency cache is not allowed (set package-manager-cache: false)`);
      }
      for (const source of [step.run, step.with?.script]) {
        if (source?.includes('${{')) errors.push(`${name}: pass inputs through env, do not interpolate: ${source}`);
      }
      // Single-quoted text is literal; double-quoted expansions are safe. The rest is not.
      const bare = (step.run ?? '').replace(/'[^']*'|"(?:\\.|[^"\\])*"/gs, '');
      for (const variable of Object.keys({ ...workflow.env, ...job.env, ...step.env })) {
        if (new RegExp(`\\$(?:${variable}\\b|\\{${variable}\\b)`).test(bare)) {
          errors.push(`${name}: quote $${variable} in shell source`);
        }
      }
    }
  }
  return errors;
}

/**
 * Rules for ci.yml. `imageRequired` ends the bootstrap stage; `hasBrowserTests` is true once
 * a Playwright suite exists.
 */
export function ciErrors(text, { imageRequired, hasBrowserTests }) {
  const errors = workflowErrors(text);
  const workflow = parseDocument(text).toJS();

  const main = { branches: ['main'] };
  if (!isDeepStrictEqual(workflow.on, { pull_request: main, push: main })) {
    errors.push('triggers must be exactly pull_request and push on main, without filters');
  }
  if (/\bsecrets\b|\btoken\b/i.test(JSON.stringify(workflow))) errors.push('no secret or token may be referenced');
  if (workflow.defaults) errors.push('do not replace the default shell');

  const allowed = ['proto', 'verify', ...(imageRequired ? ['image'] : [])];
  for (const name of allowed) {
    if (!workflow.jobs?.[name]) errors.push(`required job ${name} is missing`);
  }
  for (const [name, job] of jobsOf(workflow)) {
    if (!allowed.includes(name)) errors.push(`job ${name} is not allowed at this stage`);
    if (job.permissions) errors.push(`${name}: no job permissions during bootstrap`);
    if (job.environment) errors.push(`${name}: no deployment environment`);
  }

  const verify = [...VERIFY_COMMANDS, ...(hasBrowserTests && !imageRequired ? BROWSER_COMMANDS : [])];
  errors.push(...gateErrors('proto', workflow.jobs?.proto, PROTO_COMMANDS));
  errors.push(...gateErrors('verify', workflow.jobs?.verify, verify));

  const check = workflow.jobs?.proto?.steps?.find((step) => command(step) === PROTO_COMMANDS[1]);
  if (check && check.env?.PROTO_BASE !== PROTO_BASE) errors.push(`proto: PROTO_BASE must be ${PROTO_BASE}`);
  return errors;
}

// A required check: full checkout, pinned toolchain, then every command, with no way to skip one.
function gateErrors(name, job, commands) {
  if (!job) return [];
  const errors = [];
  const steps = job.steps ?? [];

  if ([job, ...steps].some((part) => 'if' in part || 'continue-on-error' in part) || job.needs || job.strategy) {
    errors.push(`${name}: a required gate must not be skippable`);
  }
  if (job.defaults || steps.some((step) => step.shell)) errors.push(`${name}: do not replace the shell`);

  const checkout = steps.find((step) => uses(step, 'actions/checkout'));
  if (checkout?.with?.['fetch-depth'] !== 0) errors.push(`${name}: check out the full history`);
  if (checkout?.with?.ref || checkout?.with?.repository) errors.push(`${name}: check out the event's own ref`);

  const node = steps.find((step) => uses(step, 'actions/setup-node'))?.with?.['node-version'];
  const [, minor] = /^24\.(\d+)\.\d+$/.exec(node) ?? [];
  if (!(Number(minor) >= 15)) errors.push(`${name}: pin an exact Node 24 version, at least 24.15`);

  const npm = steps.findIndex((step) => command(step) === NPM_INSTALL.run && isDeepStrictEqual(step.env, NPM_INSTALL.env));
  if (npm < 0) errors.push(`${name}: install the integrity-checked npm ${NPM_INSTALL.env.NPM_VERSION}`);

  let previous = npm;
  for (const expected of commands) {
    const position = steps.findIndex((step) => command(step) === expected);
    if (position < 0) errors.push(`${name}: missing step: ${expected}`);
    else if (position < previous) errors.push(`${name}: wrong order: ${expected}`);
    previous = Math.max(previous, position);
  }
  return errors;
}
