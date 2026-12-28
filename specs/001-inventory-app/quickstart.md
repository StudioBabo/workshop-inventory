# Quickstart & Validation Guide: Workshop Inventory App

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) |
**Data model**: [data-model.md](./data-model.md) | **Contracts**: [contracts/](./contracts/) |
**Revised**: 2026-11-08 (event-driven data, protobuf, container image, CI/CD)

Runnable guide to prove the feature works end-to-end once implemented. It references the
contracts instead of restating them. npm scripts named here are defined during
implementation (see `tasks.md`); their intended meaning is given in the table below.

## 1. Prerequisites

| Need | Version / note |
|---|---|
| Node.js | 24 LTS (≥ 24.15) or 26 LTS — Angular CLI 22 engine range |
| npm | 12.2.2, same as CI and Docker (`buf` and `protoc-gen-es` come from `npm ci` — no separate protobuf install) |
| Docker | Engine with Buildx + Compose v2 — only for §2b (container run) |
| Browsers (dev) | Current Chrome/Chromium; Playwright browsers via `npx playwright install --with-deps chromium webkit` |
| Android phone | Chrome, camera; USB debugging for `adb reverse` (optional) |
| iPhone/iPad | iOS/iPadOS 26+ Safari, camera |
| Printer | Any printer reachable by the device (AirPrint / Android print service), or use "Save as PDF" |
| HTTPS for phones | Service workers, camera and `crypto.randomUUID` need a secure context: `localhost` (desktop, or Android via `adb reverse`) or the production build served over HTTPS on dev. |

## 2. Commands

| Command | Purpose | Expected |
|---|---|---|
| `npm ci` | Install pinned dependencies | No peer-dependency errors (TypeScript 6.0.x; `@bufbuild/protobuf` = `@bufbuild/protoc-gen-es` = 2.17.0) |
| `npm run proto:gen` (`buf generate`) | Generate TS event types from `proto/workshop/inventory/events/v1/events.proto` → `src/app/core/events/gen/` | Runs automatically before `start`/`build`/`test`; works offline |
| `npm run proto:check` | Event-contract gate, same as CI: format, lint, identical `events.proto` copies, `buf breaking` against `origin/main` ([contracts/ci-cd.md](./contracts/ci-cd.md) §Event-contract check) | No findings; "nothing to compare" until `main` has the contract |
| `npm start` (`ng serve`) | Dev server at `http://localhost:4200` | App loads; **service worker disabled** in dev mode |
| `npm test` (`ng test`, Vitest) | Unit + repository + event-store tests | All green, incl. the constitution-mandated suites and event rules (§5) |
| `npm run build` (`ng build`) | Production build → `dist/workshop-inventory/browser/` | Contains `ngsw-worker.js`, `ngsw.json`, `manifest.webmanifest`, `wasm/zxing_reader.wasm`, `fonts/` |
| `npm run serve:prod` (`npx serve -s dist/workshop-inventory/browser -l 8080`) | Serve prod build **with SPA fallback** | `http://localhost:8080/c/<any-uuid>` returns the app, not a 404 |
| `npm run e2e` (Playwright) | E2E on Mobile Chrome + Mobile Safari projects against `serve:prod` (or `E2E_BASE_URL`, e.g. the container in §2b) | All green |

Phone on the same machine (Android): `adb reverse tcp:8080 tcp:8080`, then open
`http://localhost:8080` in Chrome on the phone (secure context via localhost).

The local (non-container) workflow above is unchanged by the container deployment;
`serve:prod` remains the fast path for development and e2e.

Keep `ng serve` on loopback; never expose it using `--host`. Use production builds
for phone testing. Install with the reviewed script policy and token-free `.npmrc`
from [the build contract](./contracts/container-image.md). Run `npm audit --audit-level=high`.

## 2b. Containerized run (same image as dev/prod)

Image contract: [contracts/container-image.md](./contracts/container-image.md);
pipeline: [contracts/ci-cd.md](./contracts/ci-cd.md).

| Command | Purpose | Expected |
|---|---|---|
| `docker build -t workshop-inventory:local --build-arg APP_VERSION=$(git rev-parse HEAD) .` | Multi-stage build (node:24-alpine → nginx-unprivileged:1.30-alpine) | Image builds; `proto:gen` + `ng build` run inside the build stage |
| *or* `docker pull ghcr.io/zuercheram/workshop-inventory:latest` (or `:sha-<sha>`) | Use an image published by CI | Pull succeeds (`docker login ghcr.io` first if the package is private) |
| `docker run --rm -p 127.0.0.1:8080:8080 --read-only --tmpfs /tmp workshop-inventory:local` | Serve the app on `http://localhost:8080` | Container becomes `healthy` (`docker ps`) |
| `curl -s localhost:8080/healthz` / `curl -s localhost:8080/version.json` | Health and version probes | `ok` / `{"version":"<sha>"}` |
| `curl -sI localhost:8080/ngsw.json`, `curl -sI localhost:8080/c/3f2b8c1e-9a4d-4f6b-8e21-5c7d0a9b1f34`, `curl -sI localhost:8080/main-OLD00000.js` | HTTP contract spot check | `Cache-Control: no-cache`; 200 `text/html`; **404** (container-image.md table) |
| `E2E_BASE_URL=http://localhost:8080 npm run e2e` | E2E against the real image (what CI does) | All green |
| `WI_ENV=local WI_IMAGE=workshop-inventory:local WI_HTTP_PORT=8080 docker compose -f deploy/compose.yaml up -d` | Same compose file the runtime uses | Listens on `127.0.0.1:8080` only |

`http://localhost:8080` is a secure context, so service worker, camera and
`crypto.randomUUID` work; §3 can be run against the container unchanged.

**Hosted environments** (research R20): production **`https://softroad.ch`**,
development **`https://dev.softroad.ch`** — normal releases use the same digest,
deployed by CI (`main` → dev → prod, both automatic; merging the PR is the release decision). TLS, HTTP→HTTPS
redirect and host routing are provided by the **reverse proxy at the container-runtime
level**, not by the image (assumption). Each origin has its own browser storage: test on
dev with disposable data; print labels that go on real boxes from production only (they encode
`https://softroad.ch/c/<uuid>`, [contracts/deeplink.md](./contracts/deeplink.md)). After a
deploy, `https://<host>/version.json` shows the deployed sha and open apps show
"Update ready — Reload".

### On-demand PR testing

Once `preview.yml` is on `main`, review the current PR head and wait for green PR CI.
If its tested archive expired, rerun PR CI. The preview never rebuilds it.
In Actions select `preview.yml` → **Run workflow** → `main` and enter the open PR
number. Compare the selected head SHA with `https://dev.softroad.ch/version.json`
and the running app version. Use a clean, disposable profile and no real inventory.
Clear dev site data including service workers after testing. The next healthy `main`
release takes back dev automatically. A preview never deploys to production.

## 3. Smoke test: PWA install & offline (contracts/pwa-manifest.md)

1. `npm run build && npm run serve:prod`; open `http://localhost:8080` in Chrome.
2. DevTools → Application → Manifest: no installability errors; Service Workers:
   `ngsw-worker.js` activated; Cache Storage contains the `app` prefetch group incl. the
   `.wasm` and fonts.
3. Install the app (Chrome install icon / Android "Install app"; iOS: Share → Add to Home
   Screen). It launches standalone at `/items`.
4. DevTools → Network → **Offline** (or airplane mode on the phone). Reload/relaunch:
   app works; continue with §4 scenarios partly offline. **Expected**: no network
   requests to any third-party host at any point (FR-034, constitution data ownership).
5. `/about` shows "Storage: persistent" (after the first item is created) — research R4.

## 4. End-to-end validation scenarios (mapped to spec acceptance scenarios)

Seed nothing; perform the steps in order on a phone-size viewport (or real device).
Interaction counts follow [contracts/routes.md](./contracts/routes.md) §Interaction-count
contract.

### US1 — Quickly add and count items

| # | Steps | Expected |
|---|---|---|
| US1-1 | `/items` → **Add item** → type `M4 x 20 screws` → **Next** | Quantity step shows `1` |
| US1-2 | Change to `50` → **Save** | Detail view of "M4 x 20 screws", qty 50 (3 interactions with default qty; time < 10 s — SC-001) |
| US1-3 | In detail: **Take photo** (or **Choose picture**), add description, edit title/qty | All changes visible without leaving the view |
| US1-4 | Assign container (create "Box A" inline), then **Add another** | Wizard starts with "Box A" (and location, if any) preselected; save → new detail |
| US1-5/6 | **Use one** → 49; **Restock one** → 50 | Immediate, no edit form |
| US1-7 | **Adjust…** → Use `12` → Apply | 38 (≤ 3 interactions — FR-006) |
| US1-11 | Immediately after Use 12, tap **Undo** once | 50 again after reopen; no history rewritten (FR-036) |
| US1-8 | Set qty to 0 → **Use one** | Stays 0, "Out of stock" shown; out-of-stock marker visible (FR-011) |
| US1-9 | Adjust, then fully close the app (swipe away) and reopen | Adjusted value shown (FR-033) |
| US1-10 | Edit title; delete another item (confirm) | Change reflected in list, container, search; deleted item gone everywhere |
| Edge | Title only spaces → Next disabled / "Title is required"; qty `-1`, `2.5`, `abc` → rejected, previous value kept; `999999` accepted and displayed in full; Back from quantity → title, Next restores entered amount and assignments; Cancel from either step or Back from title → no draft on re-entry, no item saved, confirmed inline records retained; deny camera permission → item still saved without image; tap **Use one** 10× fast from 50 → 40 | data-model §Quantity, §Add-item draft |
| SC-002 | From an item in "Box A": **Add another** ×10 with titles, default qty | 10 items in Box A in < 2 min |

### US2 — Organize items in containers and locations

| # | Steps | Expected |
|---|---|---|
| US2-1 | Assign an item to "Box A" | Item shows "Box A"; appears in `/containers/<A>` |
| US2-2 | Set "Box A" location `Garage – Shelf 3`; open an item in Box A without own location | Location "Garage – Shelf 3 · from Box A" |
| US2-3 | Give one Box-A item own location `Workbench` | Shows "Workbench" (own) |
| US2-4 | Three items without own location in Box A; change Box A location to `Basement` | All three show "Basement" immediately (FR-017) |
| US2-5 | Item without container → location `Drawer cabinet` | Shows "Drawer cabinet" |
| US2-6 | In wizard title step create container `Box C` and location `Loft` inline → save | Item saved with both, wizard never left (FR-018) |
| US2-7 | Move item Box A → Box B; then remove from container | Container + resolved location update each time |
| US2-8 | Item with no own location and no container location | "No location known" |
| Edge | Delete "Box A" holding items | Confirmation states item count; items kept, unassigned; those relying on Box A's location show "No location known" (data-model V-C2) |
| Edge | Delete location "Basement" in use | Confirmation states items + containers (+ inherited) counts; nothing deleted except the location (V-L2) |
| FR-020 | Open `/locations/<Garage>` | Containers at Garage + items whose resolved location is Garage |

### US3 — Search

Prepare: item "Cordless drill" in container "Tool case" at location "Garage"; container
"Screw box"; location "Screw shelf"; item "Sandpaper P120"; item with description
"fits Bosch grinder".

| # | Search | Expected |
|---|---|---|
| US3-1 | `drill` | Item hit with quantity, "Tool case", "Garage" |
| US3-2 | `screw` | Items, container "Screw box", location "Screw shelf", grouped/labelled by kind |
| US3-3 | `SANDPAPER`, `paper` | "Sandpaper P120" both times |
| US3-4 | `bosch` | Item found via description |
| US3-5 | Tap container / location hit | Container inventory / location view |
| US3-6 | **Use one** on an item hit | Quantity −1, still on results |
| US3-7 | `xyzzy` | "Nothing found" + **Add item 'xyzzy'** → wizard with title prefilled |
| SC-004 | Seed 5,000 items (dev-only seeding helper or e2e fixture), type a term | Results ≤ 1 s after typing stops (p95); measured in e2e via `performance.now()` |

### US4 — Labels and QR codes

| # | Steps | Expected |
|---|---|---|
| US4-1 | Box A with 5 items → **Labels** → *Print inventory list* → **Print** | Preview/print shows name, location, date, 5 rows with title, quantity and location/source ([contracts/labels.md](./contracts/labels.md)); ≤ 4 interactions (SC-009) |
| US4-2 | **Labels** → *Print QR label* | 40 mm QR + container name; decoding it yields `<base>/c/<A-uuid>` ([contracts/deeplink.md](./contracts/deeplink.md)) |
| US4-3 (Android) | Print/save the QR label; scan with the phone's camera/Lens | Opens the app (or Chrome tab of the app) on Box A's inventory |
| US4-3 (all, incl. iPhone) | In installed app: **Scan** → point at label | Box A inventory opens; **Use one** → SC-003 ≤ 3 interactions |
| US4-4 | Rename Box A, move it, change contents; scan the **old** printed label | Current Box A inventory (SC-006) |
| US4-5 | Delete Box A; scan its label | "Container not found" — never another container |
| US4-5 (iOS camera app) | Scan with iOS Camera (opens Safari) | Guidance "Open the app from your Home Screen and tap Scan" (research R8) |
| US4-6 | **Save / Share PDF** for both label kinds | PDF file shared/downloaded; opens and prints later |
| FR-016 | Put Box A on Shelf 3. Assign one item to Workbench. Open the list, then move the box in a second tab. | Print and PDF retain “Workbench · own” and “Shelf 3 · via box”. Reopen: only inherited rows follow the move. Clear the box location and reopen: those rows say “No location known”. QR content never changes. |
| Edge | Empty container list label | Header + "No items" |
| Edge | Container with 120 items → list label | Multiple pages, header repeated, no row cut or missing (row count = 120) |
| Edge | iOS Home Screen app → **Print** | Share sheet with PDF opens; "Print" available (research R10) |
| Offline | Airplane mode: open `/c/<id>` via in-app Scan and print preview | Both work (FR-034) |

## 5. Automated test gates (constitution: Development Workflow & Quality Gates)

`npm test` and `npm run e2e` MUST include and pass (run available suites from the first implementation PR, including browser tests against the production build before T025; require the complete suite before any release — [contracts/ci-cd.md](./contracts/ci-cd.md)):

| Gate | Covered by |
|---|---|
| Location inheritance rule | Unit tests of `resolveLocation` (all three branches + source flag) and e2e US2-2/3/4/8, inventory-list label location text |
| Non-negative whole-number quantity | Unit tests of quantity rules & parser (data-model §Quantity), rapid-tap concurrency test against fake-indexeddb (k taps ⇒ −k, floor 0), e2e US1-5..8 |
| Persistence of confirmed changes | Command/event-store tests (execute → reopen DB → read projections **and** replay the log); e2e persistent-context restart (create/adjust/assign/delete → close → relaunch → verify); reliability run of ≥ 500 mixed changes (SC-007) followed by `rebuild(log)` == live projections |
| Search across all three kinds | Unit tests of the search projection (case/partial/description, grouping) and e2e US3-1..7 |
| Deeplink contract | Round-trip/invariant tests D-1..D-5 ([contracts/deeplink.md](./contracts/deeplink.md)) |
| Event store rules | E-1 (abort ⇒ no event, no projection change; success only after `complete`), E-2 (type/payload mismatch rejected), E-3 (contiguous sequence, nothing after `*Deleted`), E-4 (re-append of the same envelope is a no-op), E-5 (no update/delete path), E-7 (no foreign `await` inside the tx — lint rule + test) against fake-indexeddb ([contracts/events.md](./contracts/events.md) §Rules) |
| Replay & integrity | P-1 property test: random command sequences ⇒ `rebuild(log)` deep-equals live projections; P-2 drop projections → reopen ⇒ identical state; P-3 tampered `quantity_after` ⇒ integrity error; P-4 via `resolveLocation` suite |
| Event contract compatibility | `buf lint` + `buf breaking` (CI `proto` job); golden binary fixture per v1 `EventType` decodes and projects identically |
| Privacy | GPS-tagged JPEG → neither stored size contains EXIF/GPS, no original persisted; `/about` discloses text retention and data-loss risk. Fail on cross-origin requests and navigations, including scanner, printing and offline/update flows. |
| Delivery | Exercise [preview races and host rejection cases](./contracts/ci-cd.md) on staging before enabling production. |
| Image HTTP contract | `deploy/smoke.sh` against the running container (CI `image` and `test` jobs; §2b) |

Manual checks (not automatable in CI): real-device camera scan (Android OS camera, in-app
scanner on iPhone), physical print of a QR label and its scan, device restart (power off)
after a burst of changes (SC-007), usability test for SC-005.

### Visual acceptance

Use the [approved gallery](design/README.md) as the reference for **every UI change**
(FR-035, SC-010). This check starts in the shell PR, not at the end of v1.

1. Load deterministic test-only sample inventory in the production build. Pin the
   Playwright browser, OS, locale, time and DPR as described in the gallery. Wait for
   local fonts, disable animations, then run `npm run e2e -- e2e/visual.spec.ts`.
2. For each newly implemented frame put the approved image and actual render side by
   side in review. Record viewport, state, result and any justified difference. For
   subsequent changes use `toHaveScreenshot` with reviewed app baselines in the pinned
   CI environment. Attach actual/expected/diff on failure, never auto-accept updates.
3. Verify the [responsive and accessibility checklist](design/README.md#review-checklist),
   including reached-by-keyboard actions, last visible row, 999,999 and large text.
   The mobile dock must not obscure the last + key. Desktop selection retains context.
   With the keyboard open at ≤520 px viewport height, type in search and confirm focus,
   field visibility and live results. Verify wizard shortcuts change only the draft.
4. US1-11 (FR-036): use 12 from 50, undo 38 → 50, reopen. Repeat with restock and set.
   Test expiry, focus pause, rapid taps, duplicate activation, concurrent edit/delete,
   failed write, no-op and replay. Reject a second Use at zero without dismissing Undo
   for the last successful use. Check update prompts wait. Repeat in search, location
   and container inventory as they land.

## 6. Troubleshooting

- SW not registering → you are on `ng serve`; use `build` + `serve:prod`.
- `/c/<id>` returns 404 on first load → static server lacks SPA fallback (`serve -s`).
- Scanner stuck "loading" offline → `.wasm` not in precache or `locateFile` path wrong
  (research R7).
- iPhone: data missing after scanning with Camera app → expected; Safari storage is
  separate from the Home Screen app (research R8). Use in-app **Scan**.
- "Container not found" when scanning a label in the right app → the label was printed
  from another origin (e.g. `dev.softroad.ch` vs `softroad.ch`); containers exist only in
  the origin where they were created.
- After a deploy the app keeps the old version → check `curl -sI https://<host>/ngsw.json`
  shows `Cache-Control: no-cache` and the reverse proxy does not cache it (R19).
- `/about` shows "Data check failed" → a projection rebuild hit an integrity error
  (data-model §Event store); the log is unchanged — report the build version.
- `npm run build` fails with `protoc-gen-es: not found` → run via npm scripts (they put
  `node_modules/.bin` on `PATH`), not a global `buf`.
