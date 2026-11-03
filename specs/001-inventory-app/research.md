# Phase 0 Research: Workshop Inventory App

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Date**: 2026-11-03

**Fixed input (user decision, not revisited)**: the app is an installable **PWA built with
TypeScript + Angular**, mobile-first (phone/tablet), offline-capable, installable without
app stores. No native/C#/Flutter/MAUI.

Versions below were checked against the npm registry and vendor docs on 2026-11-03
(`registry.npmjs.org/<pkg>` "latest" dist-tag and publish date).

| Package | Latest (checked) | Published | Maintenance signal |
|---|---|---|---|
| `@angular/core` / `@angular/cli` / `@angular/service-worker` / `@angular/pwa` | 22.2.4 / 22.2.5 | 2026-10-28/29 | Active (Google, 6-month majors) |
| `@angular/material` (+ CDK) | 22.2.5 | 2026-10-28 | Active, version-locked to Angular |
| `typescript` (Angular 22 peer range `>=6.0 <6.1`) | 6.0.3 (7.0.2 exists but is **not** supported by Angular 22) | — | Active |
| `dexie` | 4.4.7 | 2026-10-19 | Active |
| `barcode-detector` (ponyfill, Sec-ant) | 3.2.3 | 2026-10-19 | Active |
| `zxing-wasm` (dep of the above) | 3.1.6 | 2026-10-19 | Active |
| `qrcode` (+ `@types/qrcode` 1.5.6) | 1.5.4 | 2024-08-05 | Stable/mature; low churn is expected for a frozen ISO spec |
| `jspdf` | 4.2.1 | 2026-03-17 | Active |
| `vitest` | 5.1.0 (Angular 22 `@angular/build` peer: `^4.0.8 \|\| ^5.0.0`) | 2026-11-02 | Active |
| `fake-indexeddb` | 6.2.7 | 2026-10-30 | Active |
| `@playwright/test` | 1.64.1 | 2026-10-14 | Active |
| Node.js (Angular CLI engines `^22.22.3 \|\| ^24.15.0 \|\| >=26.0.0`) | 24.x "Krypton" LTS / 26.x "Lithium" LTS | — | LTS |

---

## R1 — Framework, language and toolchain

- **Decision**: Angular **22.2** (standalone components, signals, zoneless change detection,
  built-in control flow), TypeScript **6.0.x**, esbuild-based `@angular/build:application`
  builder, Node **24 LTS** (≥ 24.15) for development/CI. Reactive (typed) forms for the
  few input forms.
- **Rationale**: Current major, actively maintained; Angular CLI provides first-party PWA
  tooling (`@angular/pwa`, `@angular/service-worker`) and first-party unit-test runner
  integration (Vitest is the CLI default since v21). Signals map naturally onto
  live IndexedDB queries (see R3). TypeScript version is constrained by
  `@angular/compiler-cli@22.2.4` peer `typescript: ">=6.0 <6.1"` — TS 7 must not be used.
- **Alternatives considered**: Angular 21 (previous major — no reason to start a new
  project behind); NgModule-based architecture (legacy; standalone is the default);
  Zone.js change detection (not needed for a new app; zoneless is the current default).

## R2 — UI component library

- **Decision**: **Angular Material 22 (Material 3) + Angular CDK** — buttons/FAB, list,
  dialog, bottom sheet, snackbar, autocomplete (for container/location pickers with
  inline "Create …"), and CDK virtual scrolling for long lists.
- **Rationale**: Version-locked to Angular (no third-party drift), accessible by default
  (focus management, ARIA), 48 dp touch targets satisfy the constitution's one-handed,
  large-target workshop constraint. CDK virtual scroll keeps 5,000-item lists smooth.
- **Alternatives considered**: Ionic (adds a second framework layer and its own routing
  idioms — unnecessary for a PWA-only target); hand-rolled CSS components (more a11y
  work to maintain); Tailwind-only (styling, not behaviour/a11y).

## R3 — Offline local-first storage

- **Decision**: **IndexedDB via Dexie 4.4**. One database `workshop-inventory`, schema
  version 1 with tables `items`, `containers`, `locations`, `itemImages` (see
  [data-model.md](./data-model.md)). Dexie constructed with
  `chromeTransactionDurability: 'strict'`. Reads exposed to components as Angular signals
  by wrapping Dexie `liveQuery()` observables (`toSignal(from(liveQuery(...)))`).
  All multi-record changes (delete container → unassign items; delete location →
  unassign items + containers; delete item → delete image) run in a single `rw`
  transaction.
- **Rationale**:
  - IndexedDB is the only browser store that is asynchronous, transactional, large-quota
    and stores `Blob`s natively (needed for photos, R6) on every target browser.
  - Dexie gives typed tables, indexes, versioned schema migrations and `liveQuery`
    (re-emits after any committed write that touches the query) — this makes "shown only
    after persisted" (FR-033) the natural data flow: the UI renders committed DB state.
  - Chrome changed the IndexedDB default durability to `relaxed` in Chrome 121 (the
    `complete` event can fire before data hits disk). `strict` restores flush-before-
    complete, which is what SC-007 (0 lost changes incl. device restarts) needs. Write
    volume is tiny (single-user taps), so the performance cost is irrelevant.
    Safari/Firefox ignore/treat the hint per their own policy; that is the best the
    platform offers.
- **Alternatives considered**: `idb` 8 (thin promise wrapper — would require hand-writing
  change notification and migrations); `localStorage` (synchronous, ~5 MB, strings only,
  no transactions); SQLite-WASM on OPFS (heavier, extra WASM, worker + OPFS quirks on
  iOS, no benefit at this scale); RxDB/PouchDB (sync-oriented — sync is out of scope,
  YAGNI per Principle V).

## R4 — Durability against browser storage eviction

- **Decision**: Call `navigator.storage.persist()` after the first confirmed write and on
  each app start until granted; show persistence state on the About screen
  (`/about`, see [contracts/routes.md](./contracts/routes.md)). Recommend installing the
  app (onboarding hint on first launch and on `/about`).
- **Rationale**: Without persistent storage, browsers may evict origin data under
  storage pressure. Chrome grants persistence heuristically (installed apps qualify);
  WebKit (iOS 17+) grants it to Home Screen web apps when requested, and Home Screen web
  apps are exempt from Safari's 7-day script-writable-storage deletion. Using the app
  only in a Safari tab on iOS is therefore a durability risk and is discouraged in-app.
- **Alternatives considered**: Automatic cloud backup (out of scope per spec "Local
  data"); manual JSON export/import (not requested; noted as a possible future spec, not
  part of v1).

## R5 — Search implementation

- **Decision**: In-memory search over a normalized projection of all items, containers
  and locations (no image blobs), kept current by `liveQuery`. Matching: `NFC`-normalize
  + `toLocaleLowerCase()` both haystack and needle; substring `includes` (partial words
  anywhere, FR-023). Items match on title **or** description; containers and locations on
  name (FR-022). Input debounced ~150 ms. Results grouped Items / Containers / Locations;
  within a group: prefix matches first, then `Intl.Collator(undefined, { numeric: true,
  sensitivity: 'base' })` order. Item rows include quantity, container and resolved
  location (FR-024) computed by the single location-resolution function (R-model, see
  data-model.md §Resolved Location).
- **Rationale**: 5,000 items × short strings is a few hundred KB; a linear substring scan
  is well under 10 ms on a mid-range phone, far inside SC-004 (≤ 1 s, p95). IndexedDB
  indexes cannot do case-insensitive infix matching, so an index-based query would
  still need a full scan. One code path guarantees consistent resolution (Principle IV).
- **Alternatives considered**: Dexie `filter()` scans (same cost, but re-reads from disk
  each keystroke); full-text libraries (MiniSearch/Lunr/FlexSearch — tokenized/fuzzy
  matching would *change* semantics from "substring anywhere" and add a dependency).

## R6 — Photo capture and offline image storage

- **Decision**: Two actions on the item detail view: **"Take photo"** =
  `<input type="file" accept="image/*" capture="environment">` and **"Choose picture"** =
  `<input type="file" accept="image/*">`. On selection, decode with
  `createImageBitmap()` (honours EXIF orientation via `imageOrientation: 'from-image'`),
  downscale to max **1600 px** long edge (JPEG, quality ~0.8) and a **256 px** thumbnail
  (JPEG, ~0.7) via canvas (`OffscreenCanvas` where available), then store both `Blob`s in
  `itemImages` keyed by `itemId`. Display via `URL.createObjectURL` with revoke on
  destroy. Cancel/permission denied/decode failure → item stays saved without image and
  a non-blocking message is shown (edge case "Image problems").
- **Rationale**: The file-input capture path uses the OS camera UI on both Android and
  iOS — no camera permission prompt, no custom camera code, works in standalone PWAs.
  Downscaling keeps 5,000 photos within typical quotas (~200 KB + ~15 KB per item) and
  makes thumbnails cheap in lists (FR-019). JPEG is used because Safari's canvas cannot
  encode WebP. Separate `itemImages` table keeps list queries blob-free (fast search and
  startup).
- **Alternatives considered**: Custom `getUserMedia` camera UI (more code, worse UX, extra
  permission); storing data URLs in the item record (+33 % size, bloats every item read);
  OPFS files referenced from IndexedDB (two stores to keep consistent → violates the
  "no half-complete change" edge case unless carefully journaled).

## R7 — QR code scanning in the app

- **Decision**: In-app scanner screen (`/scan`) using the standard **`BarcodeDetector`**
  API: use the native implementation when `BarcodeDetector.getSupportedFormats()`
  includes `qr_code` (Chrome on Android), otherwise the **`barcode-detector` 3.2 ponyfill**
  (`barcode-detector/ponyfill`, ZXing-C++ compiled to WASM via `zxing-wasm` 3.1). Camera
  via `getUserMedia({ video: { facingMode: 'environment' } })`; frames sampled ~10×/s
  from a `<video>` element; stop tracks on leave. The ZXing reader `.wasm` is
  **self-hosted** (copied from `node_modules/zxing-wasm/dist/reader/` into the build
  output and wired with `prepareZXingModule({ overrides: { locateFile } })`) and
  precached by the service worker; the decoder module is lazy-loaded on first entry to
  `/scan`. Fallback when camera is denied/unavailable: "Scan from photo" (file input →
  `detect(blob)`). Decoded text is parsed by the deeplink parser (R8,
  [contracts/deeplink.md](./contracts/deeplink.md)); non-matching codes show "This is not
  a Workshop Inventory label".
- **Rationale**: Native `BarcodeDetector` is only functional on Android/ChromeOS/macOS
  Chromium and is disabled by default in Safari (incl. iOS 27), so a fallback is
  mandatory for iPhone users. The ponyfill implements the exact standard API, so app
  code is written once against a web standard and the dependency can be dropped if
  Safari ever ships the API. Both packages are actively maintained (Oct 2026 releases).
  By default `zxing-wasm` fetches its `.wasm` from the jsDelivr CDN — self-hosting is
  required for offline scanning (FR-034) and for "no data to third parties" (constitution
  Product Constraints). The JS and WASM versions must match exactly — pin both.
- **Alternatives considered**: `html5-qrcode` 2.3.8 (last release 2023-04, unmaintained);
  `qr-scanner` 1.4.2 (last release 2022-11); `jsQR` 1.4.0 (last release 2021);
  `@zxing/browser` 0.2.x (JS port, maintenance mode, weaker on small/angled codes than
  ZXing-C++); native `BarcodeDetector` only (no iOS support).

## R8 — Deeplinks: URL schema and how a scanned label opens the app

- **Decision**:
  - Deeplink URL = `<app base URL>c/<containerId>` (e.g.
    `https://inventory.example.org/c/3f2b…-…`), `containerId` = the container's
    permanent UUID. Full contract: [contracts/deeplink.md](./contracts/deeplink.md).
    The `/c/:containerId` route is a dedicated, frozen entry point that redirects to the
    internal container view, so internal routes can evolve without breaking labels.
  - **In-app scanner (R7) is the primary, all-platform scan path.** It parses the path
    and ignores the host, so it also accepts labels printed from a different origin
    (dev/preview/future domain).
  - **OS camera path** (Android): the URL opens either in the installed WebAPK (Chrome
    creates intent filters for the manifest scope; Android 12+ may require the user to
    enable "Open supported links" for the app) or in a Chrome tab — both share the same
    origin storage, so the container inventory is shown either way. Manifest
    `launch_handler: { client_mode: ["navigate-existing", "auto"] }` plus a
    `window.launchQueue` consumer reuse an already open app window.
  - **OS camera path (iOS)**: iOS opens scanned URLs in **Safari**, never in the Home
    Screen web app, and Home Screen web apps have **storage isolated from Safari**. A
    camera-app scan on iPhone therefore cannot show the user's data. Mitigation: when
    `/c/:id` loads in a non-standalone iOS context and the container is not found
    locally, show "Open Workshop Inventory from your Home Screen and tap Scan" instead of
    a misleading "container deleted" message. iPhone users scan from inside the app
    (home screen shortcut → Scan is ≤ 2 interactions before the scan, SC-003 still met).
- **Rationale**: Path-based, host-agnostic parsing plus a permanent UUID satisfies FR-029,
  FR-030 and SC-006 (rename/move/content changes never affect the URL). The iOS behaviour
  is a platform constraint of the chosen PWA stack (confirmed in WebKit docs: "website
  data of home screen web applications is kept isolated from Safari"; external links
  open in Safari); the in-app scanner fully delivers the user outcome of
  Principle V ("every QR code MUST open that container's inventory in the app").
- **Deviation note (user acknowledgement recommended, not blocking)**: the spec
  assumption "QR codes are scanned with the device's standard camera" holds on Android;
  on iOS the standard camera cannot hand the link to the installed PWA, so the in-app
  scanner is the supported path there. Recorded in plan.md §Risks.
- **Alternatives considered**: Hash URLs (`/#/c/<id>`) — work on any static host without
  rewrite rules, but are uglier and lock in a legacy URL form for the life of every label;
  custom URL scheme (`workshop-inventory://`) — not available to PWAs; Universal Links —
  native apps only; short random codes instead of UUIDs — smaller QR, but a UUID URL
  (~60 chars) already fits QR version 4–5 at ECC M, comfortably scannable at 40 mm.

## R9 — QR code generation

- **Decision**: **`qrcode` 1.5.4** used only through `QRCode.create(url, {
  errorCorrectionLevel: 'M' })` to obtain the module matrix; the app renders that matrix
  itself as inline **SVG** (`<rect>` per dark run, `shape-rendering: crispEdges`) for the
  HTML print view and as filled rectangles for the PDF renderer (R10). Quiet zone 4
  modules.
- **Rationale**: Ubiquitous, pure-JS, no WASM, works offline, typed via `@types/qrcode`.
  Rendering from the matrix yields vector output in both HTML and PDF (crisp on any
  printer at any size) from one source. The QR standard is frozen, so a mature library
  with infrequent releases is acceptable.
- **Alternatives considered**: `uqr` 0.1.x (pre-1.0 API); `qrcode-generator` 2.0 (fine,
  less common typings); `zxing-wasm` writer (would require the full ~2 MB WASM build at
  print time).

## R10 — Printing labels/lists and saving them as files

- **Decision**:
  - One pure builder produces a `LabelDocument` (inventory-list or QR label) from current
    DB state; two renderers consume it (contract:
    [contracts/labels.md](./contracts/labels.md)):
    1. **HTML print preview routes** (`/containers/:id/labels/list`,
       `/containers/:id/labels/qr`) styled with print CSS (`@media print`, `@page`), with a
       **Print** button calling `window.print()`.
    2. **PDF renderer** using **jsPDF 4.2** (lazy-loaded chunk) with an embedded
       **Noto Sans** TTF (OFL, self-hosted, precached) so any Unicode name prints. The
       **Save / Share PDF** button shares the file via Web Share API Level 2
       (`navigator.canShare({ files })`) or falls back to a download
       (`<a download>`). This is the "save as a file" path of FR-032 / US4-6.
  - **iOS standalone**: `window.print()` is reported to silently do nothing in iOS 27
    Home Screen web apps (works in Safari tabs). When `display-mode: standalone` on iOS
    is detected, the **Print** button generates the PDF and opens the share sheet,
    whose "Print" action reaches AirPrint; the interaction count stays within SC-009.
  - **QR label sizing** (label size templates are out of scope; one fixed layout): QR
    code **40 mm × 40 mm** including the 4-module quiet zone (≈ 0.8–1.0 mm per module
    for a ~60-char URL), container name below in bold, ≥ 4 mm cap height, wrapping to
    max 2 lines with ellipsis; placed at the top-left of the page inside a thin dashed
    cut outline (≈ 50 mm × 62 mm) so it can be cut out and taped on. Print colour: pure
    black on white, no anti-aliasing (`crispEdges`).
  - **Inventory list layout**: `@page { size: auto; margin: 12mm }` (A4 or Letter per
    printer), header (container name, location or "no location", generation date/time),
    table with title + quantity; `thead { display: table-header-group }` repeats the
    header on each page, `tr { break-inside: avoid }` prevents cut-off rows (edge case
    "Long inventories"); empty container prints an explicit "No items" row.
- **Rationale**: Print CSS is the lowest-effort, highest-fidelity path on Android Chrome
  and Safari tabs (OS print dialog also offers "Save as PDF"). The PDF path is needed
  anyway for a reliable "save as file" on all platforms and is the only working print
  route in iOS standalone mode. A shared `LabelDocument` keeps both outputs identical
  (Principle V "labels reflect inventory at time of printing").
- **Alternatives considered**: PDF-only (works everywhere, but on Android a blob PDF is
  downloaded and must be reopened in a viewer to print → violates SC-009's 4-interaction
  limit); `pdf-lib` (last release 2021-11, unmaintained); `@pdfme/generator`
  (template-designer oriented, heavier); rasterised canvas/PNG labels (blurry QR at
  print resolution; vector preferred).

## R11 — PWA installability and update handling (Angular conventions)

- **Decision**: `ng add @angular/pwa` (adds `@angular/service-worker`,
  `provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode(), registrationStrategy:
  'registerWhenStable:30000' })`, `ngsw-config.json`, `public/manifest.webmanifest`,
  icons). Manifest: `id: "/"`, `start_url: "/"`, `scope: "/"`, `display: "standalone"`,
  `name: "Workshop Inventory"`, `short_name: "Inventory"`, theme/background colours,
  192/512 px icons + maskable icon, `launch_handler` (R8), `shortcuts` for **Add item**
  (`/items/new`) and **Scan label** (`/scan`). `index.html` adds `apple-touch-icon`.
  `ngsw-config.json`: one `app` asset group with `installMode: prefetch` for the app
  shell, JS/CSS, icons, the ZXing `.wasm` and the PDF font (everything needed offline,
  including first offline scan/print); `navigationRequestStrategy: "performance"`; no
  `dataGroups` (there is no backend). Updates: `SwUpdate.versionUpdates` →
  on `VERSION_READY` show a snackbar "Update ready — reload"; never auto-reload during
  an add-item flow. Install: capture `beforeinstallprompt` (Chromium) to show an
  "Install app" action on `/about`; on iOS show Share → "Add to Home Screen" instructions.
- **Rationale**: First-party Angular tooling, generates a hashed asset manifest at build
  time, handles offline navigation fallback to `index.html` for deep paths like
  `/c/<id>` (FR-034: deeplinks work offline). Service workers are disabled under
  `ng serve`; PWA behaviour is validated against production builds
  (see [quickstart.md](./quickstart.md)).
- **Alternatives considered**: Workbox (more flexible, but a second build pipeline for no
  benefit here); no service worker (fails FR-034 and installability).

## R12 — Routing strategy

- **Decision**: Angular Router with `PathLocationStrategy` (clean URLs), lazy-loaded
  feature routes, `withComponentInputBinding()` for route/query params. Route map:
  [contracts/routes.md](./contracts/routes.md).
- **Rationale**: Clean, short URLs in QR codes; the service worker serves `index.html` for
  any navigation once installed; the host provides SPA fallback for first loads.
- **Alternatives considered**: Hash routing (see R8).

## R13 — Hosting and the permanent origin

- **Decision**: Deploy the production build as static files to an HTTPS static host that
  supports SPA fallback (rewrite unknown paths to `index.html`). The app derives the
  deeplink base from `document.baseURI` at label-generation time, so no origin is
  hard-coded. Recommend a **custom domain the user controls** so labels survive a
  change of hosting provider.
- **[NEEDS CLARIFICATION: production origin — which domain/host will serve the app?]**
  Every printed QR label permanently embeds this origin (FR-030). It does not block
  design, tasks or local development (labels printed from a dev/preview origin still
  work through the host-agnostic in-app scanner), but must be decided before printing
  labels "for real". Candidate hosts: Cloudflare Pages / Netlify (SPA fallback built
  in), GitHub Pages (needs `404.html` copy of `index.html`; a project page adds a base
  path such as `/workshop-inventory/` to the URL).
- **Alternatives considered**: Self-hosting on a home server (HTTPS + uptime burden);
  shipping without hosting (a PWA must be served over HTTPS to be installable).

## R14 — Testing strategy

- **Decision**:
  - **Unit/integration — Vitest via `ng test`** (Angular CLI unit-test builder, Vitest is
    the default runner since Angular 21) with **jsdom** and **fake-indexeddb 6.2**
    (`import 'fake-indexeddb/auto'`) for repository tests. Pure domain modules
    (quantity rules, location resolution, search matching, deeplink parse/format,
    label-document builder) are tested without Angular.
  - **End-to-end — Playwright 1.64** against the production build served with SPA
    fallback; projects **Mobile Chrome** (Pixel device profile, Chromium) and **Mobile
    Safari** (iPhone profile, WebKit). Restart persistence via
    `chromium.launchPersistentContext(userDataDir)` closed and reopened. Offline via
    `context.setOffline(true)` after SW install. Deeplink via direct navigation to
    `/c/<id>`. Print views asserted via `page.emulateMedia({ media: 'print' })` and
    `page.pdf()` (Chromium) page count for long lists.
  - **Scanner**: decoder adapter unit-tested by decoding QR images generated from the
    same deeplink formatter (round-trip); camera path validated manually on real devices
    ([quickstart.md](./quickstart.md) §US4).
  - Constitution-mandated automated tests: location inheritance rule, non-negative
    whole-number quantity rule (incl. rapid repeated adjustments), persistence of
    confirmed changes, search across all three entity kinds.
- **Rationale**: CLI-default runner (no Karma), real IndexedDB semantics in unit tests,
  WebKit coverage for the iPhone target.
- **Alternatives considered**: Karma/Jasmine (legacy default, deprecated path); Cypress
  (no WebKit mobile emulation parity, heavier).

## R15 — Identifiers

- **Decision**: `crypto.randomUUID()` (UUID v4, lowercase) for all entities; IDs are
  immutable and never reused.
- **Rationale**: Available in all secure contexts (HTTPS/localhost — a PWA requirement
  anyway); collision-free without coordination; a container's UUID is its permanent
  deeplink identity (FR-030).
- **Alternatives considered**: Auto-increment keys (reused/reset after DB recreation →
  a stale label could open an unrelated container, violating US4-5); ULID/nanoid (extra
  dependency, no benefit).

## R16 — Accessibility and one-handed use

- **Decision**: Material 3 components with ≥ 48 px touch targets; primary actions
  (use one / restock one / add / scan) in the lower half of the screen; all typography in
  `rem`; on iOS the root font uses `-apple-system-body` so Dynamic Type scales text;
  layouts verified at 200 % text size; out-of-stock indicated by text + icon, not colour
  alone (FR-011).
- **Rationale**: Constitution Product Constraints (large targets, larger text-size
  settings, one-handed workshop use).
- **Alternatives considered**: Fixed `px` typography (ignores OS text size).
