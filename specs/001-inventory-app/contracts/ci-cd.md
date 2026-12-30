# Contract: CI/CD Pipeline (GitHub Actions → GHCR → container runtime)

**Feature**: [../spec.md](../spec.md) | **Plan**: [../plan.md](../plan.md) §CI/CD |
**Research**: [../research.md](../research.md) R18, R19, R20 |
**Image & runtime**: [container-image.md](./container-image.md) | **Events**: [events.md](./events.md)

**Merging to `main` is the release decision.** After verification, one tested digest
runs on development and then automatically on production. The owner may temporarily
replace development with a PR preview. That path cannot promote to production.

## Bootstrap and release gates

The workflow table below describes the enabled pipeline. During bootstrap, use a
read-only token, no deployment or publisher secrets and no `pull_request_target`.
The coordinator proposes changes on a same-repository branch. Only the owner approves
and merges to protected `main`. During initial construction:

- **First implementation PR (T006) until T025:** require green `proto` and `verify` on
  the current revision. Run all available suites, including browser tests against the
  served production build as they land. Keep the PR open until the constitution's
  quantity, inheritance, durable-write and three-kind search tests run and pass.
  Record `image` as **not yet implemented**, not passed. No publishing, deployment,
  preview or rollback. A bootstrap merge approves code only.
- **Starting with the PR introducing T025:** require green `proto`, `verify` and
  `image` on that PR and every subsequent PR. Removing or skipping a job cannot
  restore bootstrap status. Missing, cancelled, stale or failed required results block
  merge. The owner checks the exact head before merging; require each stable CI check
  in the quality ruleset once available. Do not infer CI success from branch protection.
- **Release enablement is separate:** keep privileged paths disabled until the owner
  has verified access separation, staging and the applicable operator prerequisites
  (T070–T074), and authorized the automation. No retroactive release of bootstrap
  merges. Once enabled, the owner's application merge is the sole release decision;
  there is no second production approval. No bootstrap exception applies to releases.

## Workflow files

| Workflow | Trigger | Result |
|---|---|---|
| `ci.yml` | `pull_request` targeting `main` | Read-only verification; no publish or deploy. |
| `ci.yml` | `push` to `main` | Verify → build → test → promote → development → production, automatically. |
| `preview.yml` | `workflow_dispatch` on `main`, input `pr` | Reuse the tested PR CI archive for the current head; deploy only to `https://dev.softroad.ch`. |
| `deploy.yml` | `workflow_call` from the above, or `workflow_dispatch` on `main` for rollback | Apply one validated digest. Manual rollback takes an environment choice (`development` or `production`) and a previous release reference, never a preview. |
| `rescan.yml` | Weekly | Read-only rescan of deployed digests, report findings and require remediation; no deploy. |

Use fresh GitHub-hosted runners per job. Default to `contents: read`; grant only the
additional job permissions below. Pin actions by full commit SHA with version comments;
set `persist-credentials: false` on every checkout. Never use `pull_request_target` to
execute PR code. No untrusted cache restores in privileged jobs. No secret inheritance.
Pass inputs via `env:` and quote them; never interpolate expressions into shell source.
Treat Actions logs, summaries and PR artifacts as public. Exclude private host details,
inventories, raw operational logs and credentials, including from failure output.

## Jobs (`ci.yml` and preview)

1. **`proto` and `verify`** (read only): full history for `npm run proto:check -- <base>`
   below (`origin/main` for PR, push event `before` SHA for main). Use the
   pinned Node 24/npm toolchain and `npm ci` in both. Verify runs `npm audit --audit-level=high`,
   lint, `npm test` including golden fixtures and event rules, and `npm run build`.
2. **`image`** (PR only, read only): after both checks, explicitly check out
   `github.event.pull_request.head.sha` for the preview build. Use that SHA for
   `APP_VERSION` and the OCI revision, **not** `github.sha` (synthetic merge).
   Keep merge-result verification separate. Build a multi-arch OCI archive as below,
   scan both variants and test the amd64 variant from that archive. After success,
   upload the exact archive as an immutable Actions artifact with short retention
   and a run/attempt-specific name. No registry push. The [merge rule](#bootstrap-and-release-gates) applies from this job’s first PR.
3. **`build`** (main only, read only): after both checks, build the pushed commit once.
   Both CI builds use Buildx/QEMU, amd64 + arm64, full source SHA, OCI source/revision
   labels and per-platform SBOMs. No credentials, host mounts or privileged entitlements
   in builds. Upload immutable output scoped to the run. **`publish`** on a clean runner
   (`packages: write`) copies main's archive to private GHCR as `candidate-<run-id>-<attempt>`
   using pinned tooling, preserving digests. No archive execution, project scripts or npm.
4. **`test`** (main only, `packages: read`): pull the published index by digest and
   log out before testing. Apply the same checks as PR `image`: verify revision and
   SBOMs, scan both variants, block fixable High/Critical vulnerabilities and shipped
   source maps. Run amd64 read-only with tmpfs `/tmp`, no capabilities, loopback only.
   Run `deploy/smoke.sh` against the HTTP table including headers and `/version.json`,
   then Playwright Chromium and WebKit via `E2E_BASE_URL` against the container.
5. **`promote`** (main only, `packages: write`): after successful test, attach `sha-<sha>`
   and `latest` to the tested index and assert digest equality. Preview uses a separate
   **`tag-preview`** job with the same isolation but only `pr-<number>-<head-sha>`.
   Neither job checks out code or runs npm. Derive tags from trusted event/API metadata,
   never artifact names or PR outputs. Record run, source, digest and test result.
6. **Deploy** from a clean runner, no project checkout. Main deploys development first;
   production needs both successful promotion and successful public development smoke
   for that exact digest in this run. Preview has only a development job. Never deploy
   `latest` or `candidate-*`. Fail closed on any missing or failed prerequisite.

## Manual preview and main precedence

- Owner selects **Run workflow → main** and enters a positive decimal PR number.
  Check actor and re-run actor, `refs/heads/main`, and via `pull-requests: read` the
  open PR, same repository, base `main`, exact head SHA. Reject forks, closed PRs and
  invalid input. Show the selected SHA. Use workflow definitions and privileged helpers
  from trusted main, never the PR. Dispatch is a trust decision: the author can change
  PR CI. Review the exact head before dispatch; green checks alone are insufficient.
- With `actions: read`, require the latest applicable `ci.yml` run to be a completed,
  successful `pull_request` run for this repository, PR and head SHA. Verify workflow ID,
  run ID, attempt, successful image job and unique unexpired artifact ID. Validate the
  Actions artifact checksum separately from the OCI index digest, revision, platform
  coverage and SBOMs. Reject ambiguous or mismatched evidence. If missing or expired,
  rerun PR CI; never fall back to rebuilding in `preview.yml`.
- Treat the archive as untrusted data. Validate it in a clean read-only job. The isolated
  `tag-preview` job copies the same artifact by verified ID and checksum using pinned
  registry tooling, preserving the full index; require registry digest equality before
  deployment. No PR checkout, build, image load, execution or cache writes in the dispatch
  workflow: even read-only dispatch jobs share main's cache scope. Use trusted main smoke
  checks against dev. Test rejection of stale heads, expired artifacts and digest changes.
- Lock only each target's **deploy job**, including its final checks, SSH and public smoke.
  Use the same [concurrency group](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency)
  `deploy-development` across main, preview and rollback; `deploy-production` for main
  and production rollback. Set `queue: max`, `cancel-in-progress: false` once inside
  the reusable job. Builds and tests run outside these locks. Alert on cancellation or
  overflow; never assume FIFO. Recheck main inside each automatic deployment lock.
- Before preview tagging and again inside the dev lock before SSH, re-read the PR and main.
  Require the same open head and the dispatch's original `github.sha` still at main,
  with a successful automatic development deployment for that main SHA already recorded
  (trusted main push run, check the dev job via `actions: read`).
  Reject re-runs of old previews; request a fresh dispatch. A changed main invalidates
  queued previews. If main advances during SSH, its release runs after the lock releases
  and replaces the preview. A main release always writes dev, even on an unchanged digest;
  skip superseded main runs before deployment. A failed main build must not deploy;
  report what remains live. Only a fresh explicit preview can override a healthy release.
- Test races: preview running then main push; stale queued preview after main; PR updated
  or closed mid-build; simultaneous dispatches; failed dev smoke blocks production.
  Dev is shared and unmerged code can read dev storage and persist a service worker.
  Use disposable data and a separate browser profile; clear dev site data between builds.

## Event-contract check (`npm run proto:check`)

`package.json`: `"proto:check": "node scripts/proto-check.mjs"`. The same command runs
locally and in CI, on Linux, macOS and Windows. It checks format, lint, that the two
copies of `events.proto` are identical, and `buf breaking` against a base commit read from
the local clone (no network, no credentials). While the base has no event contract yet
(the first implementation PR), the comparison is skipped; an unknown base ref fails.

```js
// scripts/proto-check.mjs <base-ref>   (default: origin/main)
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const PROTO = 'proto/workshop/inventory/events/v1/events.proto';
const CONTRACT = 'specs/001-inventory-app/contracts/events.proto';
const git = (...args) => execFileSync('git', args);
const buf = (...args) =>
  execFileSync(process.execPath, ['node_modules/@bufbuild/buf/bin/buf', ...args], { stdio: 'inherit' });

buf('format', '--diff', '--exit-code');
buf('lint');

if (!readFileSync(PROTO).equals(readFileSync(CONTRACT))) {
  throw new Error(`${PROTO} and ${CONTRACT} differ: change both together`);
}

const ref = process.argv[2] ?? 'origin/main';
const base = git('rev-parse', '--verify', `${ref}^{commit}`).toString().trim(); // unknown ref: fail
const files = git('ls-tree', '-r', '--name-only', base, '--', 'buf.yaml', 'proto').toString().split('\n').filter(Boolean);
if (!files.some((f) => f.endsWith('.proto'))) {
  console.log(`No event contract at ${ref} yet, nothing to compare.`);
} else {
  const dir = mkdtempSync(join(tmpdir(), 'proto-base-'));
  try {
    for (const f of files) {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      writeFileSync(join(dir, f), git('show', `${base}:${f}`));
    }
    buf('breaking', '--against', dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
```

## Platform authorization dependency

`StudioBabo/softroad-infrastructure` owns the independent authorization control,
its implementation and the interface used by the application and host. Its plan
must define how the verifier obtains trusted evidence, binds a request to the
approved automation, operation, target and image digest, and rejects stale or
replayed requests. The automation revision identifies release workflows, helpers
and pinned dependencies, not each application commit. Keep enforcement and live
grant records outside contributor control. No workflow may attest to itself.

Steps 3–4 below describe provisional transport, **not authorization**. An image
reference, registry actor and pull token cannot establish a grant. Until the
platform contract is reviewed and approved, T024, T027–T032 and T072–T074 cannot
be completed. Record the approved revision in the application contract before
completing those tasks. The host must reject missing or invalid authorization
before any pull or restart. No reviewed interface means no remote operation.

## Deploy job and host boundary

Both workflow and host independently full-match **one ASCII string** (no surrounding
whitespace, newline, extra arguments or alternate repository). Release pattern for both
hosts; preview pattern additionally allowed **only** for the development preview path:

```regex
ghcr\.io/studiobabo/workshop-inventory:sha-[0-9a-f]{40}@sha256:[0-9a-f]{64}
ghcr\.io/studiobabo/workshop-inventory:pr-[1-9][0-9]*-[0-9a-f]{40}@sha256:[0-9a-f]{64}
```

1. Require main ref and an allowlisted target for every deploy, including reusable calls.
   Check the registry tag resolves to the supplied digest and revision; match the trusted
   successful test/promotion record. For rollback require a prior successful main release
   in the deployment log. Syntax alone is not provenance. Test wrong tags, digest mismatch,
   missing proof, extra text/newlines, wrong host and preview-to-production rejection.
2. Use separate **rootless Docker** daemons, accounts, keys and directories per environment;
   no sudo, Docker group, shared socket or access to the other's files. Operator installs
   root-owned, non-writable parent directories, authorized keys, helper, fixed `compose.yaml`
   and `.env` (`WI_ENV`, `WI_HTTP_PORT`) out of band. No CI file transfers or remote shell.
   Bind each key to a fixed command, e.g. `restrict,command="/usr/local/bin/wi-deploy production"`
   (development key fixes `development`). Disable alternate login paths for these accounts.
3. Runner pins host keys, uses mode 0600 temporary keys, strict checking and `ssh -T`
   with just the validated reference as remote command. Pipe the short-lived job token
   (`packages: read` only for registry access) via stdin following the actor line, never arguments, logs or `.env`.
   Use the triggering actor as registry username (validate the first stdin line). No long-lived PAT.
4. Helper takes environment solely from its fixed argument. Validate `SSH_ORIGINAL_COMMAND`
   as data, never evaluate it. Use a host-side per-target `flock` through pull and restart
   so a surviving remote process stays serialized after runner cancellation. Use trusted PATH, fixed rootless socket,
   directory and explicit Compose file; export only the validated `WI_IMAGE` as image input.
   Use a private temporary `DOCKER_CONFIG`, `docker login ghcr.io --password-stdin` with
   the validated username, verify tag/digest, `docker compose pull`, then logout and
   remove credentials on all paths. Run `docker compose up -d --pull never --no-build --wait
   --wait-timeout 60`. Log timestamp, target, immutable reference and result to host journal.
5. From the runner check HTTPS, HSTS, `/healthz` = `ok`, `/version.json` = expected SHA
   and `/ngsw.json` = `no-cache` within 60 seconds. Record public smoke result. Failure
   stops promotion to production; inspect live state and manually redeploy a known-good
   release if needed. Rollback does not undo browser storage or service-worker updates;
   check stored event compatibility first. See [PWA updates](./pwa-manifest.md).

## Required configuration and residual risk

The source repository is public. Keep the GHCR package private. A main-only
deployment environment does not restrict `packages: write`. Require an owner-controlled,
default-off publication switch for candidate, promotion and preview writers. Check it
before granting write access; missing or disabled means no publication, even without
deployment secrets. A workflow condition alone is not enforcement. Withhold workflow
editing rights from contributor tokens and prove that branch writers cannot publish,
promote or deploy unauthorized images. If repository-level access cannot enforce this,
keep publishing disabled until a separate owner-controlled publisher is reviewed.

After T070–T073, **before** adding deployment credentials or enabling deployment,
Amos verifies denial of direct and indirect agent production access, including via
workflow changes, devices, accounts and package writes. Repeat after any access,
settings or credential change. Record residual risks, controls and a review date.
If any boundary cannot be demonstrated, keep privileged operations disabled.

- Use separate main-only GitHub environments for development and production. Each
  deployment job retrieves only its target's `DEPLOY_SSH_HOST`, `DEPLOY_SSH_USER`,
  `DEPLOY_SSH_KEY` and `DEPLOY_SSH_KNOWN_HOSTS` from its own Bitwarden Secrets Manager
  project using a distinct read-only identity. Scope bootstrap credentials to the
  corresponding environment, never to the repository. No contributor credential or
  PR job receives these values. Keep the coordinator's GitHub-only project separate.
- Outside the application repository, enforce the owner's grant against the actual
  automation revision, requested operation, target and trusted release evidence.
  Reject changed automation until the owner renews its grant. Verify owner-only
  requests independently of workflow assertions. The host enforces the permitted
  application, environment and operations even when the caller changes. Reject stale
  requests and block releases, previews and rollbacks during maintenance or incidents.
- Protect accounts with 2FA, minimize token scopes, restrict workflow editors and rotate
  exposed credentials. Enable Dependabot alerts and security updates separately;
  configure weekly npm, Docker and Actions updates with a seven-day routine cooldown.
  Expedite urgent fixes.

Before enabling remote deployments, complete [DNS controls](./deeplink.md#origin-readiness)
and the [runtime contract](./container-image.md#runtime-contract-outside-the-image).
On a staging host verify key isolation, rejected shell/file transfers, failed-pull cleanup,
health timeout, rollback and main-over-preview ordering. These are implementation gates,
not claims of live provisioning.
