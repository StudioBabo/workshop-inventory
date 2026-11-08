# Contract: CI/CD Pipeline (GitHub Actions → GHCR → container runtime)

**Feature**: [../spec.md](../spec.md) | **Plan**: [../plan.md](../plan.md) §CI/CD |
**Research**: [../research.md](../research.md) R18, R19, R20 |
**Image & runtime**: [container-image.md](./container-image.md) | **Events**: [events.md](./events.md)

Every change reaches the user as a new immutable image. The pipeline is:
**verify (PR and `main`) → publish image to GHCR (`main`) → deploy to development
(`dev.softroad.ch`, automatic) → deploy to production (`softroad.ch`, approval)**. The
same image digest that passed verification and ran on development is promoted to
production — nothing is rebuilt between environments.

## Workflow files

| File | Triggers | Purpose |
|---|---|---|
| `.github/workflows/ci.yml` | `pull_request` (→ `main`), `push` (`main`) | Verify gates; on `main` also publish + deploy |
| `.github/workflows/deploy.yml` | `workflow_call` (from `ci.yml`), `workflow_dispatch` (input `environment`, `image` = `ghcr.io/zuercheram/workshop-inventory:sha-<sha>@sha256:<digest>`) | Reusable deploy of an already-published image; manual dispatch = redeploy / rollback to an older `sha-*` |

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
| 1 | `proto` | PR + `main` | checkout; `npm ci`; `npx buf format --diff --exit-code`; `npx buf lint`; `npx buf breaking --against "https://github.com/${{ github.repository }}.git#branch=main"` (PR) / `--against ".git#ref=${{ github.event.before }}"` (push to `main`, checkout with `fetch-depth: 0`) | Event contract stays decodable (events.md §Versioning) |
| 2 | `verify` | PR + `main` | `setup-node` (Node 24, npm cache); `npm ci`; `npm run lint`; `npm test` (`pretest` runs `proto:gen`; Vitest incl. constitution suites, event rules E-1…E-7 / P-1…P-4 and golden event fixtures); `npm run build` (`prebuild` runs `proto:gen`; generated code is not committed, R18) | Lint, unit, build |
| 3 | `image` | PR + `main`, needs 1–2 | `setup-buildx`; `metadata-action`; `build-push-action` `platforms: linux/amd64`, `load: true`, `push: false`, `build-args: APP_VERSION=${{ github.sha }}`, GHA layer cache; `docker run -d -p 8080:8080 --read-only --tmpfs /tmp` the image; `deploy/smoke.sh http://localhost:8080 <sha>` (asserts the request/`Cache-Control` table of container-image.md, `/healthz`, `/version.json`); `npx playwright install --with-deps chromium webkit`; `E2E_BASE_URL=http://localhost:8080 npm run e2e` | Image builds, serves the HTTP contract, e2e green against the **real image** |
| 4 | `publish` | `main` only, needs 3 | `permissions: packages: write`; `setup-qemu` + `setup-buildx`; `login-action` to `ghcr.io` with `GITHUB_TOKEN`; `build-push-action` `platforms: linux/amd64,linux/arm64`, `push: true`, tags `sha-${{ github.sha }}` + `latest`, OCI labels from `metadata-action`; output `image = ghcr.io/zuercheram/workshop-inventory:sha-<sha>@<digest>` | Image in registry |
| 5 | `deploy-development` | `main` only, needs 4 | `uses: ./.github/workflows/deploy.yml` with `environment: development`, `image` from job 4, `secrets: inherit` | Smoke test on `https://dev.softroad.ch` passes |
| 6 | `deploy-production` | `main` only, needs 5 | same with `environment: production` — GitHub Environment **`production` has required reviewers**, so the job waits for approval | Smoke test on `https://softroad.ch` passes |

Pull requests (incl. from forks) never receive secrets, never push images and never
deploy. Required status checks on `main` (branch protection): `proto`, `verify`,
`image`.

`latest` is a convenience tag only; runtimes always run the `sha-<sha>@sha256:<digest>`
reference written by the deploy job, so a pull of `latest` can never change what runs.

## Deploy job (`deploy.yml`, one run per environment)

Runs in GitHub Environment `development` or `production` (environment-scoped secrets
and variables below). Uses the runner's OpenSSH client only — no third-party SSH action.

1. Write `DEPLOY_SSH_KEY` to `~/.ssh/id_ed25519` (mode 600) and `DEPLOY_SSH_KNOWN_HOSTS`
   to `~/.ssh/known_hosts` — host key is **pinned**; `StrictHostKeyChecking` stays on.
2. `scp deploy/compose.yaml` to `${DEPLOY_PATH}/compose.yaml` on the host.
3. Over `ssh ${DEPLOY_SSH_USER}@${DEPLOY_SSH_HOST}` (values are passed from the runner
   as arguments/stdin, never echoed into the job log):
   ```sh
   set -eu
   cd "$DEPLOY_PATH"
   printf 'WI_ENV=%s\nWI_IMAGE=%s\nWI_HTTP_PORT=%s\n' "$ENV" "$IMAGE" "$WI_HTTP_PORT" > .env
   # only if the GHCR package is private:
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

Per GitHub **Environment** (`development`, `production`):

| Name | Kind | Meaning |
|---|---|---|
| `DEPLOY_SSH_HOST` | secret | Hostname/IP of the container runtime host for this environment |
| `DEPLOY_SSH_USER` | secret | Unprivileged deploy user on that host (member of the `docker` group or rootless Docker) |
| `DEPLOY_SSH_KEY` | secret | Private key (ed25519) whose public key is in the deploy user's `authorized_keys` (ideally restricted with `from=` / `restrict`) |
| `DEPLOY_SSH_KNOWN_HOSTS` | secret | Pinned `known_hosts` line(s) of the host |
| `GHCR_PULL_USER` / `GHCR_PULL_TOKEN` | secret (optional) | Only if the GHCR package is private: account + token with `read:packages` used on the host to pull |
| `DEPLOY_PATH` | variable | Directory on the host holding `compose.yaml` + `.env` (e.g. one per environment) |
| `WI_HTTP_PORT` | variable | Host loopback port the reverse proxy forwards to (different per environment if both share a host) |
| `PUBLIC_HOST` | variable | `dev.softroad.ch` (development) / `softroad.ch` (production) |

Repository level: `GITHUB_TOKEN` (built-in) with `packages: write` in `publish` only.
Environment `production`: required reviewer = repository owner; deployment branch
policy = `main` only.

## Runtime prerequisites (outside this repository, one-time)

Assumption (user decision): the image is pulled into a container runtime on a host the
user operates. Per environment the host provides Docker Engine with the Compose v2
plugin, the deploy user/key above, DNS `softroad.ch` / `dev.softroad.ch` → host, and a
reverse proxy that terminates TLS and forwards to `127.0.0.1:${WI_HTTP_PORT}` as
required by [container-image.md](./container-image.md) §Runtime contract. Provisioning
that host and proxy is not part of this pipeline.
