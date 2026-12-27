# Contract: PWA Manifest & Offline Shell

**Feature**: [../spec.md](../spec.md) (FR-034, Assumptions "Mobile-first", "Local data") |
**Research**: [../research.md](../research.md) R4, R7, R10, R11, R19, R20 |
**Serving**: [container-image.md](./container-image.md)

Install/launch contract the operating system relies on. Generated initially by
`ng add @angular/pwa`, then edited to these values.

## `public/manifest.webmanifest` (required members)

| Member | Value | Why |
|---|---|---|
| `id` | `"/"` | Stable app identity across updates; resolves to `https://softroad.ch/` in production (the dev origin is a separate app with its own install and storage). |
| `name` / `short_name` | `"Workshop Inventory"` / `"Inventory"` | Home-screen label. |
| `start_url` | `"/"` (origin root; the app is always served at `/`, no base path) | Opens item list. |
| `scope` | `"/"` (origin root) | MUST include `/c/` so deeplinks `https://softroad.ch/c/<uuid>` are in scope (Android link capture). |
| `display` | `"standalone"` | Installable app window (iOS + Android). |
| `launch_handler` | `{ "client_mode": ["navigate-existing", "auto"] }` | Reuse open window for captured links (Chromium); app consumes `window.launchQueue` when present. |
| `icons` | 192 px + 512 px PNG (`purpose: any`) and 512 px `purpose: maskable` | Install criteria. |
| `shortcuts` | **Add item** → `items/new`; **Scan label** → `scan` | Long-press shortcuts (Android). |
| `theme_color` / `background_color` | `#242927` / `#e9e6de` | Splash/status bar. |

`index.html` additionally: `<link rel="manifest">`, `<meta name="theme-color">`,
`<link rel="apple-touch-icon" href="icons/icon-192.png">`.

## `ngsw-config.json` (Angular service worker)

| Group | installMode | Contents |
|---|---|---|
| `app` | `prefetch` | `/index.html`, `/manifest.webmanifest`, `/*.css`, `/*.js`, `/icons/**`, `/wasm/zxing_reader.wasm`, `/fonts/NotoSans-*.ttf` |

- `navigationRequestStrategy: "performance"`; default `navigationUrls` (all navigations
  incl. `/c/**` served `index.html` offline).
- No `dataGroups` (no backend, no network data).
- No third-party URLs anywhere in the precache or at runtime (constitution: data
  ownership; research R7 self-hosted WASM); connections restricted by the image's CSP
  `connect-src 'self'` ([container-image.md](./container-image.md)).
- `/version.json` (deploy probe) and `/healthz` are **not** precached.

Precache local Barlow and Barlow Condensed WOFF2 faces (Latin and Latin Extended) for the UI as well as the PDF fonts. No font CDN.

## Offline guarantee (tested in quickstart)

After the first successful load of a production build, with the network disabled, all of
the following work: launch, add/edit/adjust/delete, search, container and location views,
`/c/:id` deeplinks, `/scan` (camera + decoding), label preview, print and PDF export.

## Origins

The manifest is identical in every environment (one image, no per-environment build):
production `https://softroad.ch`, development `https://dev.softroad.ch`, local
`http://localhost:8080` (research R20). Each origin is a separate installable app with
separate IndexedDB storage. Installability requires HTTPS, provided by the runtime-level
reverse proxy (container-image.md §Runtime contract).

## Update contract

`SwUpdate.versionUpdates` `VERSION_READY` → snackbar "Update ready — Reload". Reload is
user-initiated (never automatic while `/items/new` is active). IndexedDB schema upgrades
run via Dexie `version(n).upgrade()` on next open and never drop data.

Deploy → client update chain: the CI deploy job replaces the container
([ci-cd.md](./ci-cd.md)); nginx serves `index.html`, `ngsw.json` and `ngsw-worker.js`
with `Cache-Control: no-cache` and returns 404 (never `index.html`) for missing hashed
assets (research R19), so open clients detect the new version on their next check and
show the snackbar. Projections are rebuilt from the event log if the new version's
projector changed ([../data-model.md](../data-model.md) §Event store); the log itself is
never migrated in place.
