# Implementation Plan: Workshop Inventory App

**Branch**: `plan/inventory-app` (feature `001-inventory-app`) | **Date**: 2026-11-03 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-inventory-app/spec.md`

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

A personal, single-user inventory for spare parts, tools and consumables: two-step item
capture (title → pre-filled quantity → detail view), one-tap use/restock everywhere an
item is shown, items in containers and locations with a single location-inheritance rule,
one search across items/containers/locations, and container labels (printable inventory
list or QR code with a permanent deeplink into the container).

Technical approach (user-chosen stack, see [research.md](./research.md)): an installable,
offline-first **PWA in TypeScript + Angular 22**. All data lives on the device in
**IndexedDB (Dexie 4, strict durability)**; the UI renders only committed DB state via
`liveQuery` → signals. The Angular service worker precaches the whole app (incl. the
QR-decoder WASM and PDF font) so every core function and deeplink works offline. QR
scanning uses the standard `BarcodeDetector` API (native on Android, `barcode-detector`
ZXing-WASM ponyfill elsewhere); QR generation via `qrcode` rendered as vector; labels
print via print CSS + `window.print()` and export as PDF (jsPDF) through the share sheet.
Container deeplinks are `<appBase>c/<uuid>`, frozen for the container's lifetime.

## Technical Context

**Language/Version**: TypeScript 6.0.x (Angular 22 peer range `>=6.0 <6.1`); Node.js 24 LTS (≥ 24.15) for tooling

**Primary Dependencies**: Angular 22.2 (standalone, signals, zoneless, Router, Reactive Forms), `@angular/service-worker` + `@angular/pwa` 22.2, Angular Material/CDK 22.2, Dexie 4.4, `barcode-detector` 3.2 (→ `zxing-wasm` 3.1, self-hosted WASM), `qrcode` 1.5.4, jsPDF 4.2 (lazy) + Noto Sans TTF (self-hosted)

**Storage**: IndexedDB database `workshop-inventory` via Dexie (tables `items`, `containers`, `locations`, `itemImages`; images as JPEG `Blob`s); `navigator.storage.persist()` requested — see [data-model.md](./data-model.md)

**Testing**: Vitest via `ng test` (jsdom + fake-indexeddb 6.2) for domain/repository/component tests; Playwright 1.64 e2e (Mobile Chrome + Mobile Safari/WebKit projects) against the production build

**Target Platform**: Installable PWA, mobile-first: Android (Chrome, current) and iOS/iPadOS 26+ (Safari / Home Screen web app); desktop browsers work but are not a design target. Static HTTPS hosting with SPA fallback — production origin **[NEEDS CLARIFICATION: domain/host — research R13; does not block tasks/implementation]**

**Project Type**: Mobile-first web application (client-only SPA/PWA, no backend)

**Performance Goals**: Search results ≤ 1 s after typing stops for 95 % of searches at 5,000 items (SC-004; design target < 50 ms in-memory); quantity tap → committed value rendered < 100 ms; 60 fps scrolling of 5,000-item lists (CDK virtual scroll)

**Constraints**: Fully offline after first load (FR-034); every confirmed change durable before shown (FR-033, SC-007); no network calls to third parties (constitution: data ownership); quantities whole numbers 0…999,999 (FR-004); ≥ 48 px touch targets, scales with OS text size; frozen deeplink URL format

**Scale/Scope**: 1 user, 1 device; ≥ 5,000 items with up to one photo each (~0.2 MB); ~12 screens/routes ([contracts/routes.md](./contracts/routes.md)); 4 user stories, 34 FRs

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Constitution v1.0.0 (`.specify/memory/constitution.md`). Evaluated pre-research
(**PASS**) and re-evaluated after Phase 1 design (**PASS**, results below are post-design).

| Gate | Requirement (summary) | Design evidence | Result |
|---|---|---|---|
| **I. Minimal-Friction Capture & Adjustment** | Only title required; quantity defaults; ±1 in one interaction wherever qty shown; no added mandatory steps | Wizard: title (only required field) → quantity pre-filled `1` → save; container/location optional chips; Use/Restock on list rows, container inventory, location view, search hits, detail ([routes.md](./contracts/routes.md)). Interaction counts: add = 3, ±1 = 1, adjust-by-n = 3, label print = 4 (routes.md §Interaction-count contract). No added mandatory step. | ✅ PASS |
| **II. Find It Fast** | One search over all 3 kinds, labelled; item hits show whereabouts; partial + case-insensitive; no hidden data | In-memory search projection over items (title+description), containers, locations; grouped by kind; item hits carry qty, container, resolved location; NFC + locale-lowercase substring match ([data-model.md](./data-model.md) §Search projection, research R5). Only non-text data (images, numbers) unsearchable. | ✅ PASS |
| **III. Trustworthy Inventory State (NON-NEGOTIABLE)** | Durable before success; whole, non-negative quantities; confirmed destructive actions that never orphan/silently delete | UI shows only committed IndexedDB state (`liveQuery`); Dexie `chromeTransactionDurability: 'strict'`; storage persistence requested; all multi-record changes in single `rw` transactions; quantity rules + parser + serialized per-tap transactions (data-model §Quantity); delete container/location → confirmation with counts, items unassigned, never deleted (V-C2, V-L2); drafts never persisted. | ✅ PASS (residual platform risk: browser eviction — mitigated, see Risks) |
| **IV. Clear, Simple Organization Model** | Items/Containers/Locations only; ≤ 1 container per item; one inheritance rule applied everywhere | Exactly 3 stored entities + image blob table (an attribute of Item, not a new organizational concept); single `resolveLocation()` used by item views, container inventory, location view, search and labels (data-model §Resolved Location); no nesting. | ✅ PASS |
| **V. Physical-World Bridge & Simplicity** | Labels reflect inventory at print time; every QR opens the container in the app; deeplink valid for container lifetime; YAGNI (no accounts/sync/sharing) | `LabelDocument` snapshot from committed state, shared by print + PDF ([labels.md](./contracts/labels.md)); deeplink `<base>c/<uuid>`, UUID immutable/never reused, host-agnostic in-app scanner ([deeplink.md](./contracts/deeplink.md)); works on all platforms via in-app Scan, on Android also via OS camera. No backend, accounts, sync or analytics. | ✅ PASS (iOS system-camera limitation documented, see Risks) |
| **Product Constraints** | Single user; one-handed, large targets; no data to third parties; instant for thousands of items; larger text sizes | No accounts; Material 3 ≥ 48 px targets, primary actions bottom-reachable; self-hosted WASM/fonts, no CDN/analytics; in-memory search + virtual scroll; `rem` typography + iOS Dynamic Type (research R16). | ✅ PASS |
| **Workflow & Quality Gates** | Independently testable stories; automated tests for inheritance, quantity, persistence, search; interaction counts verified at review | Stories map to independent increments (P1 items → P2 organize/search → P3 labels); mandated test suites listed in [quickstart.md](./quickstart.md) §5; interaction-count table in routes.md for review. | ✅ PASS |

**Gate result: PASS** — no violations; Complexity Tracking not required.

## Project Structure

### Documentation (this feature)

```text
specs/001-inventory-app/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output (/speckit-plan command)
├── data-model.md        # Phase 1 output (/speckit-plan command)
├── quickstart.md        # Phase 1 output (/speckit-plan command)
├── contracts/           # Phase 1 output (/speckit-plan command)
│   ├── routes.md        #   route/screen map + interaction-count contract
│   ├── deeplink.md      #   frozen container deeplink URL schema + resolution
│   ├── labels.md        #   inventory-list & QR-label output contract
│   └── pwa-manifest.md  #   manifest, service-worker precache, offline/update contract
├── checklists/
│   └── requirements.md  # (from /speckit-specify)
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)

Single Angular CLI workspace at the repository root (the README reserves `src/` for
application code and `doc/` for documentation).

```text
angular.json                 # app "workshop-inventory"; assets copy zxing_reader.wasm → wasm/
package.json                 # scripts: start, build, serve:prod, test, e2e
ngsw-config.json             # service-worker precache (contracts/pwa-manifest.md)
playwright.config.ts         # Mobile Chrome + Mobile Safari projects, webServer = serve:prod
tsconfig*.json
public/
├── manifest.webmanifest
├── icons/                   # 192, 512, maskable
└── fonts/                   # NotoSans-Regular/Bold.ttf (PDF renderer)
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
    │   ├── data/            # Dexie db (schema v1), repositories: items, containers,
    │   │                    #   locations, item-images (transactions, delete cascades)
    │   └── services/        # inventory queries (liveQuery→signals), quantity service
    │                        #   (per-tap tx), search service, storage persistence,
    │                        #   SW update, platform detection (iOS/standalone), install
    ├── features/
    │   ├── items/           # item list, add-item wizard, item detail, adjust sheet,
    │   │                    #   image capture (downscale/thumbnail)
    │   ├── containers/      # container list, container inventory, container picker
    │   ├── locations/       # location list, location view, location picker
    │   ├── search/          # unified search page + grouped result rows
    │   ├── labels/          # inventory-list & QR print views, QR SVG renderer,
    │   │                    #   PDF renderer (lazy jsPDF), share/download
    │   ├── scan/            # scanner page, BarcodeDetector/ponyfill adapter (lazy)
    │   ├── deeplink/        # /c/:containerId resolver + not-found / iOS guidance states
    │   └── about/           # version, storage status, install prompt
    └── shared/ui/           # quantity controls, whereabouts line, confirm dialog,
                             #   inline-create picker, empty states
                             # unit tests: colocated *.spec.ts (Vitest via ng test)
e2e/
├── fixtures/                # seeding helpers (incl. 5,000-item fixture for SC-004)
├── us1-items.spec.ts
├── us2-organize.spec.ts
├── us3-search.spec.ts
├── us4-labels-deeplink.spec.ts
└── reliability.spec.ts      # persistent-context restarts, 500 mixed changes (SC-007), offline
doc/                         # user-facing notes (install, scanning on iPhone, printing)
```

**Structure Decision**: One client-only Angular application at the repo root (no backend,
no separate packages). Business rules that the constitution requires to be tested
(quantity, location inheritance, search, deeplink, label snapshot) live in framework-free
`src/app/core/domain/` so they are unit-tested without Angular or IndexedDB; persistence
is isolated in `core/data/` (tested against fake-indexeddb); features are lazy-loaded so
the scanner WASM and PDF library load only when used. E2E tests live in `e2e/`.

## Phase 0 — Research (complete)

All Technical Context unknowns resolved in [research.md](./research.md) (R1–R16) with
Decision / Rationale / Alternatives, versions verified against the npm registry on
2026-11-03. One deployment-time item remains open: production origin (R13) — it is
external to the design (deeplink base derived at runtime) and does not block Phase 2.

## Phase 1 — Design & Contracts (complete)

- [data-model.md](./data-model.md): Item, ItemImage, Container, Location; Quantity rules;
  Resolved Location; Container Label (`LabelDocument`); add-item draft state machine;
  Dexie schema v1 and transactional delete rules.
- [contracts/routes.md](./contracts/routes.md): route/screen map, stability classes,
  interaction-count contract.
- [contracts/deeplink.md](./contracts/deeplink.md): frozen URL schema, formatter/parser,
  resolution states, platform behaviour, invariants D-1…D-4.
- [contracts/labels.md](./contracts/labels.md): inventory-list and QR-label output,
  sizing, pagination, file naming.
- [contracts/pwa-manifest.md](./contracts/pwa-manifest.md): manifest members, precache,
  offline and update contract.
- [quickstart.md](./quickstart.md): prerequisites, run commands, scenario walkthrough for
  every acceptance scenario, automated test gates.

## Delivery increments (for /speckit-tasks)

1. **Foundation**: workspace, PWA scaffold, Dexie schema, domain modules + their tests.
2. **US1 (P1, MVP)**: item list, wizard, detail, quantity controls, image capture.
3. **US2 (P2)**: containers, locations, pickers with inline create, inheritance display,
   delete flows.
4. **US3 (P2)**: unified search.
5. **US4 (P3)**: label builder + print views + PDF export, `/c/:id` deeplink, in-app scanner.
6. **Hardening**: offline/restart reliability suite, 5,000-item performance, a11y at 200 %
   text, real-device checks per quickstart.

## Risks & Notes

| Risk | Impact | Mitigation |
|---|---|---|
| **iOS: system Camera opens QR URLs in Safari, whose storage is isolated from the Home Screen app** | Spec assumption "scanned with the device's standard camera" cannot hold on iOS; FR-029 is delivered through the in-app **Scan** screen there | In-app scanner on all platforms (host-agnostic parser); `/c/:id` in iOS Safari shows guidance instead of a false "deleted"; documented in `doc/`. **User acknowledgement recommended** (does not block). |
| iOS 27 standalone: `window.print()` silently no-ops | Print button would do nothing | iOS standalone → PDF via share sheet ("Print" action) (research R10). |
| Browser storage eviction (esp. if used only in a Safari tab) | Data loss → violates Principle III | `navigator.storage.persist()`, install prompt, status on `/about`; manual export/backup is out of v1 scope (spec) — candidate follow-up spec. |
| Production origin not yet chosen | Labels printed before the final domain encode the wrong host for OS-camera scans | [NEEDS CLARIFICATION] R13; in-app scanner ignores host; recommend a user-owned custom domain before printing real labels. |
| `zxing-wasm` JS/WASM version mismatch or CDN fallback | Scanner breaks offline / leaks request to CDN | Pin exact versions; copy WASM from the installed package at build; e2e offline scan-from-photo check. |

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

No constitution violations — table intentionally empty.

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| — | — | — |
