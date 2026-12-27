# Contract: Container Image & Serving

**Feature**: [../spec.md](../spec.md) (FR-029–FR-031, FR-034) |
**Research**: [../research.md](../research.md) R13, R19, R20 |
**Pipeline**: [ci-cd.md](./ci-cd.md) | **PWA**: [pwa-manifest.md](./pwa-manifest.md)

The app ships as **one OCI container image** that serves the static production build with
nginx. Main promotes one digest from dev to prod; previews run only on dev; nothing is configured at
build time per environment (the deeplink base is derived at runtime from
`document.baseURI`, [deeplink.md](./deeplink.md)).

## Environments

| Environment | Public origin | Purpose | Deployed from |
|---|---|---|---|
| **production** | `https://softroad.ch` | The user's real inventory; QR labels "for real" | every push to `main`, automatically after the `development` deploy succeeds ([ci-cd.md](./ci-cd.md)) |
| **development** | `https://dev.softroad.ch` | Testing new versions on real devices | automatic main releases or manual PR preview; next successful `main` release replaces it |
| local | `http://localhost:8080` | `docker run` on a dev machine (secure context via localhost) | local build |

Each origin has its **own** browser storage (IndexedDB is per origin): test data on
`dev.softroad.ch` never mixes with production data, and labels printed from dev encode
`https://dev.softroad.ch/c/…` (they open on dev via OS camera; the in-app scanner is
host-agnostic but finds only containers that exist in the scanning origin's storage).

## Image

| Property | Value |
|---|---|
| Registry / name | `ghcr.io/zuercheram/workshop-inventory` |
| Tags | `sha-<full git sha>` (tested, deployed), `latest` (newest tested image), `pr-<number>-<head sha>` (preview, dev only), `candidate-<run-id>-<attempt>` (pushed before its tests ran, never deployed) |
| Deployed reference | `ghcr.io/zuercheram/workshop-inventory:sha-<sha>@sha256:<digest>` (preview substitutes `pr-<number>-<sha>` for `sha-<sha>`; always pin the digest) |
| Platforms | `linux/amd64`, `linux/arm64` |
| Base (runtime) | `nginxinc/nginx-unprivileged:1.30-alpine` (nginx stable branch, runs as uid 101) |
| Base (build stage) | `node:24-alpine` (Node 24 LTS), `--platform=$BUILDPLATFORM` (output is arch-independent) |
| Listens | `8080/tcp`, plain HTTP (TLS terminates outside the image) |
| Health | `GET /healthz` → `200 ok`; Docker `HEALTHCHECK` uses it |
| Version probe | `GET /version.json` → `{"version":"<git sha>"}` (not precached; used by deploy smoke test) |
| Writable paths | none required except `/tmp` (run with `read_only: true` + tmpfs `/tmp`) |
| Env vars / secrets | none |
| OCI labels | `org.opencontainers.image.source=https://github.com/zuercheram/workshop-inventory` (links the GHCR package to the repo), `.revision=<sha>`, `.created`, `.title`, `.licenses` (via `docker/metadata-action`) |

## `Dockerfile` (multi-stage, repository root)

The excerpt shows readable tags. The implementation MUST pin the Dockerfile frontend
and both base images by `tag@sha256:<verified index digest>`; block floating references
in CI. Review updates through Dependabot. Disable source maps and check final contents.
Use npm 12.2.2 consistently (pin and integrity-check tooling before dependency install).
Commit a token-free `.npmrc` with `strict-allow-scripts=true` and `min-release-age=7`;
review each install hook in `package.json` `allowScripts`. Permit a documented, narrow
`min-release-age-exclude` only for urgent fixes. See [CI scans](./ci-cd.md).

```dockerfile
# syntax=docker/dockerfile:1
FROM --platform=$BUILDPLATFORM node:24-alpine AS build
WORKDIR /app
RUN npm install -g npm@12.2.2 --ignore-scripts && test "$(npm --version)" = 12.2.2
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY . .
ARG APP_VERSION=dev
# proto:gen runs as prebuild (buf generate → src/app/core/events/gen/)
RUN npm run build -- --define "APP_VERSION='${APP_VERSION}'" \
 && printf '{"version":"%s"}\n' "$APP_VERSION" > dist/workshop-inventory/browser/version.json

FROM nginxinc/nginx-unprivileged:1.30-alpine
COPY deploy/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/workshop-inventory/browser /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
```

`.dockerignore`: `node_modules`, `dist`, `.angular`, `.git`, `e2e/test-results`,
`playwright-report`, `src/app/core/events/gen`.

## `deploy/nginx/default.conf` (HTTP contract of the image)

Verified 2026-11-08 by running it in `nginxinc/nginx-unprivileged:1.30-alpine`
(responses listed in the table below). The `/index.html` rule was added 2026-12-26 and
checked together with the whole table on nginx 1.26.3; `deploy/smoke.sh` re-checks it on
the real image.

```nginx
server {
  listen 8080;
  server_name _;
  root /usr/share/nginx/html;
  absolute_redirect off;
  server_tokens off;

  # A `types` block replaces inherited types, so re-include the stock table first.
  include /etc/nginx/mime.types;              # includes application/wasm
  types { application/manifest+json webmanifest; }

  gzip on;
  gzip_vary on;
  gzip_min_length 1024;
  gzip_types text/css application/javascript application/json application/manifest+json application/wasm image/svg+xml;

  set $csp "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

  location = /healthz {
    access_log off;
    default_type text/plain;
    add_header Cache-Control "no-store" always;
    return 200 "ok\n";
  }

  # Content-hashed bundles from the Angular application builder (name-XXXXXXXX.js/.css).
  location ~* "^/[a-z0-9_-]+-[A-Z0-9]{8}\.(?:js|css)$" {
    try_files $uri =404;
    add_header Cache-Control "public, max-age=31536000, immutable";   # no "always": 404s not cached
    add_header Content-Security-Policy $csp always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "no-referrer" always;
  }

  # Any other file (has an extension): real file or 404 — never the SPA fallback.
  # ngsw-worker.js, ngsw.json, manifest, icons, wasm, fonts, version.json: always revalidate.
  location ~ "\.[A-Za-z0-9]+$" {
    try_files $uri =404;
    add_header Cache-Control "no-cache" always;
    add_header Content-Security-Policy $csp always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "no-referrer" always;
  }

  # App shell. `try_files … /index.html` below is an internal redirect, so nginx picks the
  # location again for /index.html: this exact match must carry the document's headers,
  # otherwise the extension rule above answers and Permissions-Policy is lost.
  location = /index.html {
    add_header Cache-Control "no-cache" always;
    add_header Content-Security-Policy $csp always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "no-referrer" always;
    add_header Permissions-Policy "camera=(self), microphone=(), geolocation=()" always;
  }

  # SPA fallback for app routes (/items, /c/<uuid>, …).
  location / {
    try_files $uri /index.html;
  }
}
```

| Request | Status | `Content-Type` | `Cache-Control` |
|---|---|---|---|
| `/`, `/items`, `/c/<uuid>` | 200 (index.html) | `text/html` | `no-cache` |
| `/main-ABCD1234.js` (hashed, exists) | 200 | `application/javascript` | `public, max-age=31536000, immutable` |
| `/main-OLD00000.js` (hashed, gone after a deploy) | **404** (never index.html) | `text/html` | — |
| `/ngsw-worker.js`, `/ngsw.json` | 200 | `application/javascript` / `application/json` | `no-cache` |
| `/manifest.webmanifest` | 200 | `application/manifest+json` | `no-cache` |
| `/wasm/zxing_reader.wasm` | 200 | `application/wasm` | `no-cache` |
| `/icons/missing.png` | 404 | `text/html` | `no-cache` |
| `/healthz` | 200 | `text/plain` | `no-store` |

All responses except `/healthz` carry the CSP; `/`, app routes and `/index.html` also
carry `Permissions-Policy`.

Rules behind the headers (research R19):
- `index.html`, `ngsw-worker.js`, `ngsw.json` MUST NOT be cached stale by the HTTP
  cache, otherwise the service worker never sees new versions.
- A missing asset MUST return 404, not `index.html` — the Angular service worker
  hash-checks assets and a HTML body under a `.js` URL would poison the update.
- CSP `connect-src 'self'` restricts browser connections but does not prevent all
  disclosure (e.g. navigation). Fail e2e on any external request or navigation; `'wasm-unsafe-eval'` is required for the self-hosted ZXing WASM. Production
  build sets `optimization.styles.inlineCritical: false` (critical-CSS inlining adds an
  inline `onload` handler that this CSP blocks).

Trial `Content-Security-Policy-Report-Only: require-trusted-types-for 'script'; trusted-types angular`
on dev documents. Inspect local violations while testing jsPDF, scanner and service worker
registration before enforcement. No external reporting. Lint against `bypassSecurityTrust*`
and direct `innerHTML` sinks.

## Runtime contract (outside the image)

Assumption (user decision): the image is **pulled into a container runtime**; TLS
certificates, HTTPS redirects, HSTS and host-based routing for `softroad.ch` and
`dev.softroad.ch` are provided by a **reverse proxy at the runtime level** (e.g. Caddy,
Traefik or nginx on the host), not by this image.

The reverse proxy MUST:
- terminate TLS for `softroad.ch` (production) and `dev.softroad.ch` (development) and
  forward to the matching container's port 8080, preserving the request path;
- serve the app at the origin root `/` (manifest `scope`/`start_url` and deeplinks
  `https://softroad.ch/c/<uuid>` assume no path prefix);
- pass `Cache-Control` / CSP headers through unchanged and not add its own caching of
  `index.html`, `ngsw-worker.js`, `ngsw.json`;
- redirect `http://` → `https://` (service worker, camera and `crypto.randomUUID` need a
  secure context);
- send `Strict-Transport-Security` on **both** HTTPS origins, starting with a short
  positive `max-age` and increasing to 31536000 after validation. No `includeSubDomains`
  until all subdomains support HTTPS. Smoke-test the header on each deploy.

Recommend `X-Robots-Tag: noindex` on development. Use only disposable test data there.

### `deploy/compose.yaml` (operator-installed, root-owned, one per environment)

```yaml
name: workshop-inventory-${WI_ENV}         # workshop-inventory-production / -development
services:
  web:
    image: ${WI_IMAGE}                     # exported by the forced command (tag@digest)
    restart: unless-stopped
    read_only: true
    tmpfs: [/tmp]
    security_opt: [no-new-privileges:true]
    cap_drop: [ALL]
    ports:
      - "127.0.0.1:${WI_HTTP_PORT}:8080"   # only the local reverse proxy reaches it
```

Root-owned `.env` contains only fixed `WI_ENV` and `WI_HTTP_PORT`. Neither it nor
Compose is writable by CI or the deploy account. Use separate rootless users, sockets,
keys, directories and ports; see [host boundary](./ci-cd.md#deploy-job-and-host-boundary).
