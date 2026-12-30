# Implementation Plan: Workshop Inventory App

**Branch**: `plan/inventory-app` (feature `001-inventory-app`) | **Date**: 2026-11-03, **revised 2026-11-08** (PR #2 review: event-driven data, protobuf contracts, container deployment, CI/CD) and **2026-12-26** (automatic production deploy, in-app scanning accepted, CI fixes); **2026-12-27** (PR previews and security review) | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-inventory-app/spec.md` + PR #2 review comment

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

A personal, single-user inventory for spare parts, tools and consumables: two-step item
capture (title → pre-filled quantity → detail view), one-tap use/restock everywhere an
item is shown, items in containers and locations with a single location-inheritance rule,
one search across items/containers/locations, and container labels (printable inventory
list or QR code with a permanent deeplink into the container).

**Architecture (revised)**: an offline-first Angular 22 PWA whose data layer is
**event-driven** — every confirmed change is a command that becomes protobuf-defined
domain events in an append-only, on-device event log (the source of truth), from which
items/containers/locations are projected in the same durable transaction; the app ships
as one nginx container image from GHCR, deployed by GitHub Actions to
`https://dev.softroad.ch` and `https://softroad.ch`.

Technical approach (user-chosen stack, see [research.md](./research.md)):
- **UI**: installable, offline-first **PWA in TypeScript + Angular 22**; the Angular
  service worker precaches the whole app (incl. QR-decoder WASM and PDF font) so every
  core function and deeplink works offline. QR scanning via the standard
  `BarcodeDetector` API (native on Android, `barcode-detector` ZXing-WASM ponyfill
  elsewhere); QR generation via `qrcode` rendered as vector; labels print via print CSS
  + `window.print()` and export as PDF (jsPDF) through the share sheet.
- **Data (event-driven, R17)**: UI action → **command** → pure `decide(projection,
  command)` → **events** ([contracts/events.md](./contracts/events.md)) → appended to the
  `events` log **and** folded into the `items` / `containers` / `locations`
  **projections** by a pure `evolve()` — all in **one** strict-durability Dexie
  transaction. The UI renders only committed projections (`liveQuery` → signals) and
  shows success only after commit (**durable-before-shown**, E-1). Projections are
  disposable and rebuildable by replaying the log (P-1/P-2). Image bytes are
  content-addressed blobs referenced by events (data-model §Blobs).
- **Event contracts (R18)**: proto3 schema `workshop.inventory.events.v1`
  ([contracts/events.proto](./contracts/events.proto)), TS generated with **buf 1.75 +
  protoc-gen-es 2.17**, runtime **@bufbuild/protobuf 2.17**; events stored as protobuf
  binary; `buf breaking` guards every stored event's decodability.
- **Future extension path (not built)**: the envelope (`event_id` idempotency,
  per-aggregate `sequence`, reserved fields 9–15 for actor/device) is the unit a later
  multi-user / backend-sync spec can ship as-is (events.md §Extension path).
- **Deployment (R19, R20)**: multi-stage `Dockerfile` → nginx static image
  `ghcr.io/studiobabo/workshop-inventory` ([contracts/container-image.md](./contracts/container-image.md)),
  pulled by the container runtime; TLS/reverse proxy at runtime level. GitHub Actions
  verifies every PR and on `main` builds, tests, pushes (`sha-*` + `latest`) and deploys
  via a restricted SSH command ([contracts/ci-cd.md](./contracts/ci-cd.md)).
- Container deeplinks are `https://softroad.ch/c/<uuid>` in production
  (`https://dev.softroad.ch/c/<uuid>` on dev), frozen for the container's lifetime.

## Parts Bench interface

Implement [the approved visual contract](design/README.md) (FR-035, SC-010). Theme
Material/CDK with [the reference tokens](design/tokens.css) and self-host Barlow and
Barlow Condensed for the UI. Keep Noto Sans for PDFs. Provide a shared app shell,
responsive list/detail layout, docked actions, location badges, counter and feedback bar.
The [prototype](design/prototype.html) is a design artifact only: do not copy its
storage, mock scanner, HTML export or inline scripts into the app or production image.

**Constitution recheck (I–V): PASS.** The dock leaves ±1 reachable. Undo is optional,
uses the [existing command bus](contracts/events.md#undo-a-count-change) and never
rewrites history (FR-036). Search, location resolution and stable printed links are
unchanged. Require [visual evidence](quickstart.md#visual-acceptance) per UI increment.

## Technical Context

**Language/Version**: TypeScript 6.0.x (Angular 22 peer range `>=6.0 <6.1`); proto3 for event contracts; Node.js 24 LTS (≥ 24.15) for tooling and the image build stage

**Primary Dependencies**: Angular 22.3.2+ (standalone, signals, zoneless, Router, Reactive Forms), `@angular/service-worker` + `@angular/pwa` 22.3.2+, Angular Material/CDK 22.3.2+, Dexie 4.4, **`@bufbuild/protobuf` 2.17.0** (runtime) with dev tooling **`@bufbuild/buf` 1.75.0** + **`@bufbuild/protoc-gen-es` 2.17.0** (`target=ts`), `barcode-detector` 3.2 (→ `zxing-wasm` 3.1, self-hosted WASM), `qrcode` 1.5.4, jsPDF 4.2 (lazy) + Noto Sans TTF (self-hosted)

**Architecture pattern**: Event-driven / event-sourced local data layer — commands → events → projections. **Events are the source of truth**; `items`, `containers`, `locations` are projections ([data-model.md](./data-model.md) §Event store, [contracts/events.md](./contracts/events.md)). Projection is synchronous inside the write transaction (no async bus). Sync/multi-user is an **extension path only**, not built (constitution V).

**Event contracts**: [contracts/events.proto](./contracts/events.proto), package `workshop.inventory.events.v1`; implementation copy `proto/workshop/inventory/events/v1/events.proto`; `buf.yaml` (lint STANDARD, breaking FILE) + `buf.gen.yaml` → `src/app/core/events/gen/` (generated, not committed); `npm run proto:gen` runs before build/test (research R18)

**Storage**: IndexedDB database `workshop-inventory` via Dexie, `chromeTransactionDurability: 'strict'`: append-only `events` (protobuf binary + index columns), projections `items`, `containers`, `locations`, content-addressed `blobs` (SHA-256-keyed JPEGs), `meta` (projector version); `navigator.storage.persist()` requested — see [data-model.md](./data-model.md)

**Testing**: Vitest via `ng test` (jsdom + fake-indexeddb 6.2) for domain, decide/evolve, event-store rules (E-1…E-7, P-1…P-4, replay property tests, golden protobuf fixtures) and components; Playwright 1.64 e2e (Mobile Chrome + Mobile Safari/WebKit projects) against the production build **and, in CI, against the built container image**; `buf lint` / `buf breaking` for the event contract

**Target Platform**: Installable PWA, mobile-first: Android (Chrome, current) and iOS/iPadOS 26+ (Safari / Home Screen web app); the responsive desktop rail and split view are a v1 design target (FR-035). Served by an nginx container image; **production origin `https://softroad.ch`**, **development origin `https://dev.softroad.ch`** (both at origin root `/`; research R20)

**Deployment**: OCI image `ghcr.io/studiobabo/workshop-inventory` (multi-stage `Dockerfile`: `node:24-alpine` build → `nginxinc/nginx-unprivileged:1.30-alpine`, port 8080, read-only, `/healthz`, `/version.json`; linux/amd64 + arm64), pulled and run by a container runtime with Docker Compose (`deploy/compose.yaml`). **Assumption**: TLS termination, HTTP→HTTPS redirect and host routing for both domains are provided by a reverse proxy at the container-runtime level, not by the image ([contracts/container-image.md](./contracts/container-image.md) §Runtime contract)

**CI/CD**: GitHub Actions — see §CI/CD below and [contracts/ci-cd.md](./contracts/ci-cd.md)

**Project Type**: Mobile-first web application (client-only SPA/PWA, no backend; static container image)

**Performance Goals**: Search results ≤ 1 s after typing stops for 95 % of searches at 5,000 items (SC-004; design target < 50 ms in-memory over projections); quantity tap → committed value rendered < 100 ms (one small event append + projection row update per tap); 60 fps scrolling of 5,000-item lists (CDK virtual scroll); full projection rebuild (only on projector change) of ~150k events in a few seconds

**Constraints**: Fully offline after first load (FR-034); every confirmed change durable before shown (FR-033, SC-007, rule E-1); stored events immutable and decodable forever (E-5, `buf breaking`); no network calls to third parties (constitution: data ownership; CSP `connect-src 'self'`); quantities whole numbers 0…999,999 (FR-004); ≥ 48 px touch targets, scales with OS text size; frozen deeplink URL format and production host

**Scale/Scope**: 1 user, 1 device per origin; ≥ 5,000 items with up to one photo each (~0.2 MB); ~10–30 events per item over its life; ~12 screens/routes ([contracts/routes.md](./contracts/routes.md)); 4 user stories, 36 FRs; 2 hosted environments (dev, prod)

## CI/CD

Full contract: [contracts/ci-cd.md](./contracts/ci-cd.md) (research R20).
The table describes the enabled pipeline. [Bootstrap rules](./contracts/ci-cd.md#bootstrap-and-release-gates):
`proto` and `verify` from T006, `image` from the PR introducing T025. During setup,
merges are code-only. No release until the owner has verified isolation, completed
T070–T074 and authorized automation.

| Stage | When | What |
|---|---|---|
| **PR gates** | every pull request to `main` | `proto` (buf format/lint/breaking vs `main`, identical contract copies) · `verify` (`npm ci`, lint, unit tests incl. constitution + event-store suites, `ng build`) · `image` (build the image, run it, HTTP smoke test, Playwright e2e against the container). No push, no deploy secrets, no deploy. |
| **Release decision** | Amos merges the PR | The only manual release gate. Require stable checks through `main-quality-gates`. Until each applicable check is enforced, Amos verifies it on the exact PR head before merging. See [bootstrap rules](./contracts/ci-cd.md#bootstrap-and-release-gates). |
| **Preview** | owner dispatch on `main` with PR number | Reuse the tested PR CI archive for the exact open head without rebuilding; publish `pr-<number>-<sha>` digest to dev only. No path to prod. |
| **Release** | push to `main` | Re-run checks; isolated build → publish candidate → read-only test and scan → promote same digest to `sha-*` and `latest`. |
| **Development** | automatic after promotion | Replace any preview via restricted SSH; check public health, headers and version. Lock only deployment through smoke testing; recheck refs inside the lock so stale previews cannot overwrite a newer release. |
| **Production** | automatic after dev success | Same tested digest, separate key and rootless runtime, public smoke on `https://softroad.ch`. |
| Rollback | manual `workflow_dispatch` from `main` | Validate a previously successful release by tag and digest against deployment history. |

**Platform dependency:** `StudioBabo/softroad-infrastructure` owns the [release authorization interface](./contracts/ci-cd.md#platform-authorization-dependency). Its reviewed contract is a prerequisite for completing T024, T027–T032 and T072–T074. Local application work and read-only verification do not depend on it.

**Before enabling deployment:** secure DNS, install the host-owned Compose configuration
and forced commands, test account isolation, then enable separate main-only environments
with distinct Bitwarden projects and independent authorization. See [required configuration](./contracts/ci-cd.md#required-configuration-and-residual-risk).
Keep GHCR private; use short-lived tokens. Require reviewed install scripts, digest pins,
SBOMs, dependency and container scans, and HSTS. These are planned controls, not live settings.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Constitution v1.0.0 (`.specify/memory/constitution.md`). Evaluated pre-research
(**PASS**), after Phase 1 design (**PASS**, 2026-11-03), and **re-evaluated after the
2026-11-08 revision** (event-driven data, protobuf, container image, CI/CD) — results
below are post-revision.

| Gate | Requirement (summary) | Design evidence | Result |
|---|---|---|---|
| **I. Minimal-Friction Capture & Adjustment** | Only title required; quantity defaults; ±1 in one interaction wherever qty shown; no added mandatory steps | Wizard: title (only required field) → quantity pre-filled `1` → save; container/location optional chips; Use/Restock on list rows, container inventory, location view, search hits, detail ([routes.md](./contracts/routes.md)). Interaction counts: add = 3, ±1 = 1, adjust-by-n = 3, label print = 4 (routes.md §Interaction-count contract). **Revision**: events are an internal persistence mechanism — no screen, step or confirmation is added; a tap still = one command = one transaction (`ItemQuantityAdjusted`). | ✅ PASS |
| **II. Find It Fast** | One search over all 3 kinds, labelled; item hits show whereabouts; partial + case-insensitive; no hidden data | In-memory search projection over the `items` (title+description), `containers`, `locations` **projections**; grouped by kind; item hits carry qty, container, resolved location; NFC + locale-lowercase substring match ([data-model.md](./data-model.md) §Search projection, research R5). Only non-text data (images, numbers) unsearchable. **Justified exclusion**: the event log's history (former titles, past adjustments) is not current inventory data and is not shown anywhere in v1 (spec Assumption "no history log of adjustments"), so it is not searched. | ✅ PASS |
| **III. Trustworthy Inventory State (NON-NEGOTIABLE)** | Durable before success; whole, non-negative quantities; confirmed destructive actions that never orphan/silently delete | **E-1**: all events of a command + projection updates + new blobs in **one** Dexie `rw` transaction with `chromeTransactionDurability: 'strict'`; UI reports success only after `complete` and renders only committed projections (`liveQuery`). **E-4** idempotent append, **E-3** contiguous per-aggregate sequence, **E-5** immutable log, **E-7** no foreign `await` in tx. Quantities: `uint32` on the wire, `decide` enforces 0…999,999 (**E-6**), replay re-verifies `previous + delta = quantity_after` (**P-3**); rapid taps serialize as contiguous events (data-model §Quantity). Deletes: confirmation with counts; `DeleteContainer` / `DeleteLocation` emit unassignment events for every reference **before** the terminal `*Deleted` in the same transaction — items never deleted, nothing orphaned (V-C2, V-L2). Projections rebuildable from the log (**P-1/P-2**); integrity failure never silently corrects. Storage persistence requested; drafts never persisted. Deploys never touch device data (per-origin IndexedDB; `buf breaking` + golden fixtures keep old events decodable). | ✅ PASS (residual platform risk: browser eviction — mitigated, see Risks) |
| **IV. Clear, Simple Organization Model** | Items/Containers/Locations only; ≤ 1 container per item; one inheritance rule applied everywhere | Exactly 3 aggregates (`EntityType` ITEM/CONTAINER/LOCATION); image blobs are an attribute of Item, not a new organizational concept; events carry only ids; whereabouts always computed by the single `resolveLocation()` (**P-4**) for item views, container inventory, location view, search and labels; no nesting. | ✅ PASS |
| **V. Physical-World Bridge & Simplicity** | Labels reflect inventory at print time; every QR opens the container in the app; deeplink valid for container lifetime; YAGNI (no accounts/sync/sharing) | `LabelDocument` snapshot from committed projections, shared by print + PDF ([labels.md](./contracts/labels.md)); deeplink **`https://softroad.ch/c/<uuid>`** (production origin now fixed), container `entity_id` immutable/never reused, host-agnostic in-app scanner ([deeplink.md](./contracts/deeplink.md)). **YAGNI**: no backend, accounts, sync or analytics are built; sync/multi-user is an **extension path only** (envelope fields + rules documented in events.md, envelope numbers 9–15 left undefined). Event sourcing and protobuf are an explicit user decision (PR #2) implemented in-house (~few hundred lines, one runtime dependency `@bufbuild/protobuf`), not a speculative feature; CI/CD and container image are delivery infrastructure, not product features. | ✅ PASS (iOS system-camera limitation documented, see Risks) |
| **Product Constraints** | Single user; one-handed, large targets; no data to third parties; instant for thousands of items; larger text sizes | No accounts; Material 3 ≥ 48 px targets, primary actions bottom-reachable. **No third-party network calls**: self-hosted WASM/fonts, no CDN/analytics; image CSP `connect-src 'self'` restricts connections; e2e detects cross-origin requests; buf generation uses only built-in well-known types (no BSR fetch); inventory data never leaves the device — CI/CD and GHCR handle only the app image. In-memory search over projections + virtual scroll; quantity tap = one small transaction; `rem` typography + iOS Dynamic Type (research R16). | ✅ PASS |
| **Workflow & Quality Gates** | Independently testable stories; automated tests for inheritance, quantity, persistence, search; interaction counts verified at review | Stories map to independent increments (Foundation incl. event store → P1 items → P2 organize/search → P3 labels); mandated suites + event-store rule tests + replay property tests listed in [quickstart.md](./quickstart.md) §5 and run by CI as each suite lands on **every implementation PR** and again on `main` before any deploy; the user merges only when they are green ([ci-cd.md](./contracts/ci-cd.md)); interaction-count table in routes.md for review. | ✅ PASS |

**Gate result: PASS** — no violations; Complexity Tracking not required. The added
architecture (event log, protobuf codegen, container, pipeline) adds no user-facing
step, no new organizational concept and no data flow off the device.

## Project Structure

### Documentation (this feature)

```text
specs/001-inventory-app/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output (/speckit-plan command)
├── data-model.md        # Phase 1 output (/speckit-plan command)
├── quickstart.md        # Phase 1 output (/speckit-plan command)
├── design/              # Visual contract, tokens, gallery, offline prototype and capture script
├── contracts/           # Phase 1 output (/speckit-plan command)
│   ├── routes.md        #   route/screen map + interaction-count contract
│   ├── deeplink.md      #   frozen container deeplink URL schema + resolution
│   ├── labels.md        #   inventory-list & QR-label output contract
│   ├── pwa-manifest.md  #   manifest, service-worker precache, offline/update contract
│   ├── events.proto     #   protobuf event contract (workshop.inventory.events.v1)
│   ├── events.md        #   event catalog, rules E-1..E-7 / P-1..P-4, versioning, sync path
│   ├── container-image.md # image, nginx HTTP contract, environments, runtime contract
│   └── ci-cd.md         #   GitHub Actions gates, GHCR publish, deploy-to-runtime, secrets
├── checklists/
│   └── requirements.md  # (from /speckit-specify)
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)

Single Angular CLI workspace at the repository root (the README reserves `src/` for
application code and `doc/` for documentation).

```text
angular.json                 # app "workshop-inventory"; assets copy zxing_reader.wasm → wasm/
package.json                 # scripts: proto:gen (buf generate; pre-start/build/test), proto:check,
                             #   start, build, serve:prod, test, e2e, lint
buf.yaml                     # buf v2: module proto/, lint STANDARD, breaking FILE
buf.gen.yaml                 # protoc-gen-es target=ts → src/app/core/events/gen/ (clean)
ngsw-config.json             # service-worker precache (contracts/pwa-manifest.md)
playwright.config.ts         # Mobile Chrome + Mobile Safari; baseURL = E2E_BASE_URL or serve:prod
tsconfig*.json
Dockerfile                   # multi-stage: node:24-alpine build → nginx-unprivileged:1.30-alpine
.dockerignore
proto/
└── workshop/inventory/events/v1/
    └── events.proto         # used by the build; byte-identical to contracts/events.proto
scripts/
└── proto-check.mjs          # event-contract gate, local + CI (contracts/ci-cd.md)
deploy/
├── nginx/default.conf       # HTTP contract (contracts/container-image.md)
├── compose.yaml             # runtime service definition (installed by operator, never CI)
└── smoke.sh                 # HTTP-contract / version smoke test (CI + deploy)
.github/
├── workflows/
│   ├── ci.yml               # PR + main: proto, verify, image(+e2e); main: build/publish/test/promote, dev then prod
│   ├── preview.yml          # manual PR → development only
│   ├── rescan.yml           # weekly image scans
│   └── deploy.yml           # restricted deploy / manual release rollback
└── dependabot.yml           # npm + github-actions + docker updates
public/
├── manifest.webmanifest
├── icons/                   # 192, 512, maskable
└── fonts/                   # Local Barlow families (UI) + NotoSans-Regular/Bold.ttf (PDF)
src/
├── index.html               # manifest link, theme-color, apple-touch-icon
├── main.ts
├── styles.scss              # Material theme, rem typography
├── print.scss               # @media print / @page rules for label views
└── app/
    ├── app.config.ts        # router, service worker, zoneless, Material
    ├── app.routes.ts        # contracts/routes.md (lazy feature routes, /c/:id frozen)
    ├── core/
    │   ├── domain/          # pure TS, no Angular: quantity rules + parser, resolveLocation,
    │   │                    #   search matcher/projection, deeplink format/parse, ids,
    │   │                    #   label-document builder, validation
    │   ├── events/          # pure TS: commands, decide() + evolve() per aggregate
    │   │   │                #   (item, container, location), envelope factory, upcast,
    │   │   │                #   rebuild/replay, integrity checks (P-1..P-4)
    │   │   ├── gen/         # GENERATED by buf (git-ignored): events_pb.ts
    │   │   └── fixtures/    # golden binary events, one per v1 EventType
    │   ├── data/            # Dexie db (schema v1: events, items, containers, locations,
    │   │                    #   blobs, meta), EventStore.append (E-2..E-5), CommandBus
    │   │                    #   (one strict rw tx per command, E-1/E-7), blob store (§Blobs),
    │   │                    #   projection read queries
    │   └── services/        # inventory queries (liveQuery→signals over projections),
    │                        #   command dispatch for features, image preparation (downscale,
    │                        #   SHA-256), search service, storage persistence, SW update,
    │                        #   platform detection (iOS/standalone), install
    ├── features/
    │   ├── items/           # item list, add-item wizard, item detail, adjust sheet,
    │   │                    #   image capture
    │   ├── containers/      # container list, container inventory, container picker
    │   ├── locations/       # location list, location view, location picker
    │   ├── search/          # unified search page + grouped result rows
    │   ├── labels/          # inventory-list & QR print views, QR SVG renderer,
    │   │                    #   PDF renderer (lazy jsPDF), share/download
    │   ├── scan/            # scanner page, BarcodeDetector/ponyfill adapter (lazy)
    │   ├── deeplink/        # /c/:containerId resolver + not-found / iOS guidance states
    │   └── about/           # version, storage status, data check status, install prompt
    └── shared/ui/           # quantity controls, whereabouts line, confirm dialog,
                             #   inline-create picker, empty states
                             # unit tests: colocated *.spec.ts (Vitest via ng test)
e2e/
├── fixtures/                # seeding helpers (incl. 5,000-item fixture for SC-004)
├── us1-items.spec.ts
├── us2-organize.spec.ts
├── us3-search.spec.ts
├── us4-labels-deeplink.spec.ts
└── reliability.spec.ts      # persistent-context restarts, 500 mixed changes (SC-007) + replay check, offline
doc/                         # user-facing notes (install, scanning on iPhone, printing)
```

**Structure Decision**: One client-only Angular application at the repo root (no backend,
no separate packages), plus delivery files (`Dockerfile`, `deploy/`, `.github/workflows/`)
and the protobuf source (`proto/`). Business rules that the constitution requires to be
tested (quantity, location inheritance, search, deeplink, label snapshot) and the event
logic (`decide`/`evolve`/replay) live in framework-free `src/app/core/domain/` and
`src/app/core/events/` so they are unit-tested without Angular or IndexedDB; persistence
(event store, command transaction, blobs) is isolated in `core/data/` (tested against
fake-indexeddb); features only dispatch commands and read projections. Features are
lazy-loaded so the scanner WASM and PDF library load only when used. E2E tests live in
`e2e/`.

## Phase 0 — Research (complete)

All Technical Context unknowns resolved in [research.md](./research.md) (R1–R20) with
Decision / Rationale / Alternatives. R1–R16: versions verified 2026-11-03. Revision
2026-11-08 added **R17** (event-driven local-first data layer), **R18** (protobuf + buf /
protoc-gen-es codegen; buf 1.75.0, protoc-gen-es 2.17.0, @bufbuild/protobuf 2.17.0 —
lint, codegen, TS 6.0.3 compile and binary round-trip executed), **R19** (nginx container
serving incl. service-worker `Cache-Control`; config executed in
`nginx-unprivileged:1.30-alpine` = nginx 1.30.6), **R20** (GHCR + GitHub Actions
deploy-to-runtime, origins). The former open item — production origin (R13) — is
**resolved**: `https://softroad.ch` (prod), `https://dev.softroad.ch` (dev).

## Phase 1 — Design & Contracts (complete, revised 2026-11-08)

- [data-model.md](./data-model.md): **§Event store** (append-only `events` log, protobuf
  binary, per-aggregate sequence, idempotent append, command transaction, replay /
  rebuild, integrity), **§Blobs** (content-addressed images), projections Item /
  Container / Location; Quantity rules; Resolved Location; Container Label
  (`LabelDocument`); add-item draft state machine; Dexie schema v1 and transactional
  delete rules as event sequences.
- [contracts/events.proto](./contracts/events.proto) + [contracts/events.md](./contracts/events.md):
  event envelope and 17 event types, command → event catalog, rules E-1…E-7 / P-1…P-4,
  versioning, future sync extension path.
- [contracts/container-image.md](./contracts/container-image.md): image, Dockerfile, nginx
  HTTP contract, environments, runtime/reverse-proxy contract, compose file.
- [contracts/ci-cd.md](./contracts/ci-cd.md): workflows, jobs, PR gates, publish, deploy
  via SSH + compose, smoke tests, rollback, required secrets.
- [contracts/routes.md](./contracts/routes.md): route/screen map, stability classes,
  interaction-count contract (unchanged).
- [contracts/deeplink.md](./contracts/deeplink.md): frozen URL schema with production base
  `https://softroad.ch/c/<uuid>`, formatter/parser, resolution states, platform
  behaviour, invariants D-1…D-5.
- [contracts/labels.md](./contracts/labels.md): inventory-list and QR-label output,
  sizing, pagination, file naming, origin note.
- [contracts/pwa-manifest.md](./contracts/pwa-manifest.md): manifest members, precache,
  origins, offline and update contract.
- [quickstart.md](./quickstart.md): prerequisites, local and containerized run, hosted
  environments, scenario walkthrough for every acceptance scenario, automated test gates.

## Delivery increments (for /speckit-tasks)

1. **Foundation**: workspace, PWA scaffold, `proto/` + buf config + codegen, event store
   (Dexie schema v1, `EventStore`, `CommandBus`, blobs, rebuild) with rule tests
   E-1…E-7 / P-1…P-4, domain modules + their tests; **CI skeleton** (`proto`, `verify`
   jobs) from the first implementation PR. Include the pure three-kind search matcher
   and tests from T050/T052 before the first merge; integration and UI remain in US3.
2. **Delivery pipeline**: `Dockerfile`, `deploy/nginx/default.conf`, `deploy/smoke.sh`,
   `deploy/compose.yaml`, `image` job (e2e against the container), isolated GHCR jobs,
   `preview.yml`, `rescan.yml`, host boundary and race tests,
   `deploy.yml` to development then production (needs runtime host + secrets — see
   Risks). Can proceed in parallel with US1 once the build exists.
3. **US1 (P1, MVP)**: item commands/events, item list, wizard, detail, quantity
   controls, image capture (blobs).
4. **US2 (P2)**: container/location commands/events, pickers with inline create,
   inheritance display, delete flows as event sequences.
5. **US3 (P2)**: unified search over projections.
6. **US4 (P3)**: label builder + print views + PDF export, `/c/:id` deeplink
   (`https://softroad.ch/c/<uuid>`), in-app scanner.
7. **Hardening**: offline/restart reliability suite with replay check, 5,000-item
   performance (incl. rebuild time), a11y at 200 % text, real-device checks per
   quickstart on `dev.softroad.ch`.

## Risks & Notes

| Risk | Impact | Mitigation |
|---|---|---|
| **iOS: system Camera opens QR URLs in Safari, whose storage is isolated from the Home Screen app** | The standard camera cannot open the installed app on iOS; FR-029 is delivered through the in-app **Scan** screen there | In-app scanner on all platforms (host-agnostic parser); `/c/:id` in iOS Safari shows guidance instead of a false "deleted"; documented in `doc/`. **Accepted by the user (2026-12-26)**; spec updated. |
| iOS 27 standalone: `window.print()` silently no-ops | Print button would do nothing | iOS standalone → PDF via share sheet ("Print" action) (research R10). |
| Browser storage eviction (esp. if used only in a Safari tab) | Data loss → violates Principle III | `navigator.storage.persist()`, install prompt, status on `/about`; manual export/backup is out of v1 scope (spec) — candidate follow-up spec. |
| Production host is now frozen in every printed label (`https://softroad.ch/c/<uuid>`) | Losing/changing the domain or adding a path prefix breaks OS-camera scans of all labels | User-owned domain (R20); app served at origin root; host change treated as a breaking change of deeplink.md; in-app scanner ignores host as fallback. |
| Labels printed from `dev.softroad.ch` | Point to dev; container only exists in dev's storage | Documented in labels.md / container-image.md; print real labels from production only. |
| Workflow-capable repository writer | Could request secrets or alter release logic | Keep deployment credentials out of repository secrets. Require main-only environments, independent grant enforcement, host restrictions and tested denials. Block release if a contributor can bypass them. |
| Shared dev preview | Unmerged code can read dev data and leave a service worker behind | Disposable data/profile only. Clear dev site data; verify version after main replaces preview. |
| DNS delegation failures observed 2026-12-27 | Neither hosted origin usable at check time | Block remote rollout and real labels until [origin readiness](./contracts/deeplink.md#origin-readiness) passes. |
| Runtime host, reverse proxy (TLS) and separate deployment environments and independent authorization are prerequisites | Deploy jobs cannot run until provisioned | Assumption documented (container-image.md §Runtime contract, ci-cd.md §Required configuration); run read-only PR gates without them. Keep privileged jobs disabled until the bootstrap conditions are met. Once enabled, missing prerequisites fail closed and alert the owner. |
| A merged change reaches production without a further stop | A defect the checks miss goes live | Accepted by the user: PR review is the control. Smoke + e2e run on the published digest, development must deploy healthily first, rollback redeploys an earlier `sha-*` image. Rollback cannot repair local data or guarantee older code can read newer events. |
| Event-log growth / rebuild cost | Slower start-up only when the projector changes | Normal start reads projections; rebuild only on `PROJECTOR_VERSION` change; measured in hardening at 5,000 items. Compaction deliberately not in v1 (E-5). |
| Breaking an event schema after release | Old events undecodable → data loss (Principle III) | `buf breaking` on every PR and on `main` before deploy; golden binary fixtures; additive-only rules + upcasters (events.md §Versioning). |
| IndexedDB transaction auto-commit on foreign `await` | Half-applied command | Rule E-7 (all async prep before tx), lint rule + test; single atomic tx per command. |
| Stale service worker after deploy | Users stay on an old version | `no-cache` for `index.html` / `ngsw.json` / `ngsw-worker.js`, 404 for missing assets (R19); smoke test checks headers through the public origin. |
| `zxing-wasm` JS/WASM version mismatch or CDN fallback | Scanner breaks offline / leaks request to CDN | Pin exact versions; copy WASM from the installed package at build; e2e offline scan-from-photo check. |

## Separate scope decisions before real inventory use

Do not rely on browser persistence as backup. Propose a separate Spec Kit feature for
manual event-log and photo export/restore: warn about unencrypted exports, bound file
and expanded sizes, validate schema, event invariants and image types before atomic
restore, and test recovery on a fresh device. Separately specify confirmed full local
erasure and deletion semantics before sync. Neither adds a v1 command in this plan.

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

No constitution violations — table intentionally empty.

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| — | — | — |
