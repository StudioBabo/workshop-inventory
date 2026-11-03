# Quickstart & Validation Guide: Workshop Inventory App

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) |
**Data model**: [data-model.md](./data-model.md) | **Contracts**: [contracts/](./contracts/)

Runnable guide to prove the feature works end-to-end once implemented. It references the
contracts instead of restating them. npm scripts named here are defined during
implementation (see `tasks.md`); their intended meaning is given in the table below.

## 1. Prerequisites

| Need | Version / note |
|---|---|
| Node.js | 24 LTS (≥ 24.15) or 26 LTS — Angular CLI 22 engine range |
| npm | bundled with Node |
| Browsers (dev) | Current Chrome/Chromium; Playwright browsers via `npx playwright install --with-deps chromium webkit` |
| Android phone | Chrome, camera; USB debugging for `adb reverse` (optional) |
| iPhone/iPad | iOS/iPadOS 26+ Safari, camera |
| Printer | Any printer reachable by the device (AirPrint / Android print service), or use "Save as PDF" |
| HTTPS for phones | Service workers, camera and `crypto.randomUUID` need a secure context: `localhost` (desktop, or Android via `adb reverse`) or an HTTPS preview URL (static host preview deploy or an HTTPS tunnel). |

## 2. Commands

| Command | Purpose | Expected |
|---|---|---|
| `npm ci` | Install pinned dependencies | No peer-dependency errors (TypeScript 6.0.x) |
| `npm start` (`ng serve`) | Dev server at `http://localhost:4200` | App loads; **service worker disabled** in dev mode |
| `npm test` (`ng test`, Vitest) | Unit + repository tests | All green, incl. the constitution-mandated suites (§5) |
| `npm run build` (`ng build`) | Production build → `dist/workshop-inventory/browser/` | Contains `ngsw-worker.js`, `ngsw.json`, `manifest.webmanifest`, `wasm/zxing_reader.wasm`, `fonts/` |
| `npm run serve:prod` (`npx serve -s dist/workshop-inventory/browser -l 8080`) | Serve prod build **with SPA fallback** | `http://localhost:8080/c/<any-uuid>` returns the app, not a 404 |
| `npm run e2e` (Playwright) | E2E on Mobile Chrome + Mobile Safari projects against `serve:prod` | All green |

Phone on the same machine (Android): `adb reverse tcp:8080 tcp:8080`, then open
`http://localhost:8080` in Chrome on the phone (secure context via localhost).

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
| US1-8 | Set qty to 0 → **Use one** | Stays 0, "Out of stock" shown; out-of-stock marker visible (FR-011) |
| US1-9 | Adjust, then fully close the app (swipe away) and reopen | Adjusted value shown (FR-033) |
| US1-10 | Edit title; delete another item (confirm) | Change reflected in list, container, search; deleted item gone everywhere |
| Edge | Title only spaces → Next disabled / "Title is required"; qty `-1`, `2.5`, `abc` → rejected, previous value kept; `999999` accepted and displayed in full; Back during wizard → nothing saved; deny camera permission → item still saved without image; tap **Use one** 10× fast from 50 → 40 | data-model §Quantity, §Add-item draft |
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
| US4-1 | Box A with 5 items → **Labels** → *Print inventory list* → **Print** | Preview/print shows name, location, date, 5 rows title+qty ([contracts/labels.md](./contracts/labels.md)); ≤ 4 interactions (SC-009) |
| US4-2 | **Labels** → *Print QR label* | 40 mm QR + container name; decoding it yields `<base>/c/<A-uuid>` ([contracts/deeplink.md](./contracts/deeplink.md)) |
| US4-3 (Android) | Print/save the QR label; scan with the phone's camera/Lens | Opens the app (or Chrome tab of the app) on Box A's inventory |
| US4-3 (all, incl. iPhone) | In installed app: **Scan** → point at label | Box A inventory opens; **Use one** → SC-003 ≤ 3 interactions |
| US4-4 | Rename Box A, move it, change contents; scan the **old** printed label | Current Box A inventory (SC-006) |
| US4-5 | Delete Box A; scan its label | "Container not found" — never another container |
| US4-5 (iOS camera app) | Scan with iOS Camera (opens Safari) | Guidance "Open the app from your Home Screen and tap Scan" (research R8) |
| US4-6 | **Save / Share PDF** for both label kinds | PDF file shared/downloaded; opens and prints later |
| Edge | Empty container list label | Header + "No items" |
| Edge | Container with 120 items → list label | Multiple pages, header repeated, no row cut or missing (row count = 120) |
| Edge | iOS Home Screen app → **Print** | Share sheet with PDF opens; "Print" available (research R10) |
| Offline | Airplane mode: open `/c/<id>` via in-app Scan and print preview | Both work (FR-034) |

## 5. Automated test gates (constitution: Development Workflow & Quality Gates)

`npm test` and `npm run e2e` MUST include and pass:

| Gate | Covered by |
|---|---|
| Location inheritance rule | Unit tests of `resolveLocation` (all three branches + source flag) and e2e US2-2/3/4/8, inventory-list label location text |
| Non-negative whole-number quantity | Unit tests of quantity rules & parser (data-model §Quantity), rapid-tap concurrency test against fake-indexeddb (k taps ⇒ −k, floor 0), e2e US1-5..8 |
| Persistence of confirmed changes | Repository tests (write → reopen DB → read); e2e persistent-context restart (create/adjust/assign/delete → close → relaunch → verify); reliability run of ≥ 500 mixed changes (SC-007) |
| Search across all three kinds | Unit tests of the search projection (case/partial/description, grouping) and e2e US3-1..7 |
| Deeplink contract | Round-trip/invariant tests D-1..D-4 ([contracts/deeplink.md](./contracts/deeplink.md)) |

Manual checks (not automatable in CI): real-device camera scan (Android OS camera, in-app
scanner on iPhone), physical print of a QR label and its scan, device restart (power off)
after a burst of changes (SC-007), usability test for SC-005.

## 6. Troubleshooting

- SW not registering → you are on `ng serve`; use `build` + `serve:prod`.
- `/c/<id>` returns 404 on first load → static server lacks SPA fallback (`serve -s`).
- Scanner stuck "loading" offline → `.wasm` not in precache or `locateFile` path wrong
  (research R7).
- iPhone: data missing after scanning with Camera app → expected; Safari storage is
  separate from the Home Screen app (research R8). Use in-app **Scan**.
