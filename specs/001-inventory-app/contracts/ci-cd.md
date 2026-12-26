# Contract: CI/CD Pipeline (GitHub Actions → GHCR → container runtime)

**Feature**: [../spec.md](../spec.md) | **Plan**: [../plan.md](../plan.md) §CI/CD |
**Research**: [../research.md](../research.md) R18, R19, R20 |
**Image & runtime**: [container-image.md](./container-image.md) | **Events**: [events.md](./events.md)

Every change reaches the user as a new immutable image. **Merging a pull request into
`main` is the release decision** (user decision, 2026-12-26): everything after the merge
runs automatically, with no further approval. The pipeline is: **verify (PR and `main`) →
publish and test the image (`main`) → deploy to development (`dev.softroad.ch`) → deploy
to production (`softroad.ch`) once development is healthy**. The image is built once on
`main`; that digest is tested, deployed to development and then deployed to production.

## Workflow files

| File | Triggers | Purpose |
|---|---|---|
| `.github/workflows/ci.yml` | `pull_request` (→ `main`), `push` (`main`) | Verify gates; on `main` also publish + deploy |
| `.github/workflows/deploy.yml` | `workflow_call` (from `ci.yml`), `workflow_dispatch` (input `environment`, `image` = `ghcr.io/zuercheram/workshop-inventory:sha-<sha>@sha256:<digest>`) | Reusable deploy of an already-published image; manual dispatch = redeploy / rollback to an older `sha-*` (only tested images carry that tag) |

Workflow-level settings: `permissions: contents: read` (jobs elevate only what they
need); `concurrency: ci-${{ github.ref }}` with `cancel-in-progress: true` for PRs;
deploy jobs use `concurrency: deploy-<environment>` with `cancel-in-progress: false` (a
running deploy is never interrupted). Actions are pinned by full commit SHA with the
version in a comment; Dependabot (`github-actions` ecosystem) proposes updates.
Versions current on 2026-11-08 (R20): `actions/checkout` v7, `actions/setup-node` v7,
`docker/setup-qemu-action` v4, `docker/setup-buildx-action` v4, `docker/login-action`
v4, `docker/metadata-action` v6, `docker/build-push-action` v7.

## Jobs (`ci.yml`)

| # | Job | Runs on | Steps (summary) | Gate |
|---|---|---|---|---|
| 1 | `proto` | PR + `main` | checkout with `fetch-depth: 0`; `npm ci`; `npm run proto:check -- <base>` (§Event-contract check) with `<base>` = `origin/main` (PR) / `${{ github.event.before }}` (push to `main`) | Event contract stays decodable (events.md §Versioning) |
| 2 | `verify` | PR + `main` | `setup-node` (Node 24, npm cache); `npm ci`; `npm run lint`; `npm test` (`pretest` runs `proto:gen`; Vitest incl. constitution suites, event rules E-1…E-7 / P-1…P-4 and golden event fixtures); `npm run build` (`prebuild` runs `proto:gen`; generated code is not committed, R18) | Lint, unit, build |
| 3 | `image` | PR only, needs 1–2 | `setup-buildx`; `metadata-action`; `build-push-action` `platforms: linux/amd64`, `load: true`, `push: false`, `build-args: APP_VERSION=${{ github.sha }}`, GHA layer cache; `docker run -d -p 8080:8080 --read-only --tmpfs /tmp` the image; `deploy/smoke.sh http://localhost:8080 <sha>` (asserts the response table of container-image.md incl. `Permissions-Policy`, `/healthz`, `/version.json`); `npx playwright install --with-deps chromium webkit`; `E2E_BASE_URL=http://localhost:8080 npm run e2e` | Image builds, serves the HTTP contract, e2e green against the **real image** |
| 4 | `publish` | `main` only, needs 1–2 | `permissions: packages: write`; `setup-qemu` + `setup-buildx`; `login-action` to `ghcr.io` with `GITHUB_TOKEN`; `build-push-action` `platforms: linux/amd64,linux/arm64`, `push: true`, `build-args: APP_VERSION=${{ github.sha }}`, tag `candidate-${{ github.sha }}` only, OCI labels from `metadata-action`; pull **that digest** and run the same `smoke.sh` + Playwright e2e as job 3; only if green, `docker buildx imagetools create` adds the tags `sha-${{ github.sha }}` and `latest` to the same digest (asserted equal, no rebuild); output `image = ghcr.io/zuercheram/workshop-inventory:sha-<sha>@<digest>` | The published digest itself passed smoke + e2e |
| 5 | `deploy-development` | `main` only, needs 4 | `uses: ./.github/workflows/deploy.yml` with `environment: development`, `image` from job 4, `secrets: inherit` | Smoke test on `https://dev.softroad.ch` passes |
| 6 | `deploy-production` | `main` only, needs 4 and 5 | same with `environment: production`, same `image`; starts automatically when job 5 succeeded | Smoke test on `https://softroad.ch` passes |

The e2e run in job 4 uses the `linux/amd64` variant of the digest; the `linux/arm64`
variant holds the same static files on the arm64 nginx base and is built but not executed
in CI. A `candidate-*` tag without a matching `sha-*` tag is an image that failed its
tests; it is never deployed.

Pull requests (incl. from forks) never receive deploy secrets, never push images and
never deploy.

**Merge rule**: merge only when `proto`, `verify` and `image` are green. GitHub does not
enforce this here: branch protection is unavailable for this private repository on its
current plan (checked 2026-12-26). The safety net is that `main` runs the checks again,
and a failure in job 1, 2 or 4 stops the pipeline before anything is deployed.

`latest` is a convenience tag only; runtimes always run the `sha-<sha>@sha256:<digest>`
reference written by the deploy job, so a pull of `latest` can never change what runs.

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

## Deploy job (`deploy.yml`, one run per environment)

Runs once per environment with the values of that environment (§Required configuration).
Names below are without their `DEV_` / `PROD_` prefix. Uses the runner's OpenSSH client
only — no third-party SSH action.

1. Write `DEPLOY_SSH_KEY` to `~/.ssh/id_ed25519` (mode 600) and `DEPLOY_SSH_KNOWN_HOSTS`
   to `~/.ssh/known_hosts` — host key is **pinned**; `StrictHostKeyChecking` stays on.
2. `scp deploy/compose.yaml` to `${DEPLOY_PATH}/compose.yaml` on the host.
3. Over `ssh ${DEPLOY_SSH_USER}@${DEPLOY_SSH_HOST}` (values are passed from the runner
   as arguments/stdin, never echoed into the job log):
   ```sh
   set -eu
   cd "$DEPLOY_PATH"
   printf 'WI_ENV=%s\nWI_IMAGE=%s\nWI_HTTP_PORT=%s\n' "$ENV" "$IMAGE" "$WI_HTTP_PORT" > .env
   # the GHCR package is private:
   printf '%s' "$GHCR_PULL_TOKEN" | docker login ghcr.io -u "$GHCR_PULL_USER" --password-stdin
   docker compose pull
   docker compose up -d --wait --wait-timeout 60      # waits for HEALTHCHECK = healthy
   docker image prune -f --filter "label=org.opencontainers.image.source=https://github.com/zuercheram/workshop-inventory" --filter "until=168h"
   ```
   The previous `.env` is kept as `.env.previous` before overwrite (manual rollback aid).
4. **Smoke test through the public origin** (proves proxy + TLS + new version):
   `curl -fsS https://${PUBLIC_HOST}/healthz` → `ok`;
   `curl -fsS https://${PUBLIC_HOST}/version.json` → `{"version":"<sha>"}` (retry ≤ 60 s);
   `curl -fsSI https://${PUBLIC_HOST}/ngsw.json` → `Cache-Control: no-cache`.
   Failure → job fails (the container keeps running; rollback = re-run `deploy.yml` with
   the previous `sha-*` image, which is immutable in GHCR).

Clients update via the service worker: after a deploy, open apps detect the new
`ngsw.json` and show "Update ready — Reload" ([pwa-manifest.md](./pwa-manifest.md)).
IndexedDB data is per origin and untouched by deploys; event/projection compatibility is
guaranteed by `buf breaking` + golden fixtures + projection rebuild (data-model §Event
store).

## Required configuration (names only — no values in the repository)

**Repository-level** Actions secrets and variables, one set per environment, prefixed
`DEV_` or `PROD_` (e.g. `DEV_DEPLOY_SSH_HOST`, `PROD_DEPLOY_SSH_HOST`). `deploy.yml` picks
the set from its `environment` input, e.g.
`secrets[format('{0}_DEPLOY_SSH_KEY', inputs.environment == 'production' && 'PROD' || 'DEV')]`.
GitHub Environments are not used: on the repository's current plan their secrets and
protection rules are not available for private repositories.

| Name | Kind | Meaning |
|---|---|---|
| `DEPLOY_SSH_HOST` | secret | Hostname/IP of the container runtime host for this environment |
| `DEPLOY_SSH_USER` | secret | Unprivileged deploy user on that host (member of the `docker` group or rootless Docker) |
| `DEPLOY_SSH_KEY` | secret | Private key (ed25519) whose public key is in the deploy user's `authorized_keys` (ideally restricted with `from=` / `restrict`) |
| `DEPLOY_SSH_KNOWN_HOSTS` | secret | Pinned `known_hosts` line(s) of the host |
| `GHCR_PULL_USER` / `GHCR_PULL_TOKEN` | secret | Account + token with `read:packages` used on the host to pull (the GHCR package is private; not needed if it is made public) |
| `DEPLOY_PATH` | variable | Directory on the host holding `compose.yaml` + `.env` (e.g. one per environment) |
| `WI_HTTP_PORT` | variable | Host loopback port the reverse proxy forwards to (different per environment if both share a host) |
| `PUBLIC_HOST` | variable | `dev.softroad.ch` (development) / `softroad.ch` (production) |

Additionally `GITHUB_TOKEN` (built-in) with `packages: write` in `publish` only.

## Runtime prerequisites (outside this repository, one-time)

Assumption (user decision): the image is pulled into a container runtime on a host the
user operates. Per environment the host provides Docker Engine with the Compose v2
plugin, the deploy user/key above, DNS `softroad.ch` / `dev.softroad.ch` → host, and a
reverse proxy that terminates TLS and forwards to `127.0.0.1:${WI_HTTP_PORT}` as
required by [container-image.md](./container-image.md) §Runtime contract. Provisioning
that host and proxy is not part of this pipeline.
