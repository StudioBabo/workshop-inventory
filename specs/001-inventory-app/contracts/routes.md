# Contract: Routes & Screens

**Feature**: [../spec.md](../spec.md) | **Data model**: [../data-model.md](../data-model.md)

The app's user-facing interface contract: every URL the app answers, what it shows, which
actions it offers, and which requirements it serves. Paths are relative to the app base
URL (`document.baseURI`, see [deeplink.md](./deeplink.md)). Router: Angular
`PathLocationStrategy`, lazy feature routes, route/query params bound to component inputs.

Stability classes:
- **Frozen** — printed on physical labels; MUST NOT change for the life of the app.
- **Stable** — used by manifest shortcuts or internal links; change only with a redirect.
- **Internal** — may change freely.

## Global shell

- Follow [Parts Bench](../design/README.md) on every route (FR-035). Below 900 px,
  reserve space for a full-width action bar above navigation. At 900 px and up use a
  navigation rail and list/detail panes when space permits. Keep row actions unobstructed.
- On each eligible committed quantity change, show **Undo** as specified by [FR-036](../spec.md)
  and [event rules](events.md#undo-a-count-change). Announce the count without stealing
  focus. Keep Undo above the keyboard, dock and navigation. During its five-second
  window, announce errors immediately inline; defer unrelated success and update
  prompts. Only a newer committed count replaces Undo, not a rejected tap.
- Top app bar with a **search field** on every list screen. Update `/search?q=` as
  the user types without losing focus. Never hide active search when the keyboard opens.
- In the wizard, shortcuts **1 / 5 / 10 / 25 / 50 / 100** set only the draft quantity.
  They never submit the form or skip the title step. On detail, show photo controls
  below the count and whereabouts. List thumbnails appear only for attached photos.
- Phone bottom navigation / desktop rail: **Items** (`/items`) · **Containers** (`/containers`) ·
  **Locations** (`/locations`) · **Scan** (`/scan`).
- Snackbar host for confirmations/rejections ("Out of stock", "Saved"), and the
  service-worker "Update ready — reload" prompt (never during `/items/new`).

## Route table

| Path | Class | Screen / behaviour | Key actions | Spec refs |
|---|---|---|---|---|
| `/` | Stable | Redirect → `/items` (manifest `start_url`). | — | — |
| `/items` | Internal | Item list (all items, collator order, virtual scroll). Row: thumbnail, title, quantity, out-of-stock marker, container + resolved location. | **Use one** / **Restock one** per row; Docked **Add item** → `/items/new` | FR-005, FR-011, US1-1 |
| `/items/new` | Stable | Add-item wizard. Query: `title?` (prefill, from empty search), `containerId?`, `locationId?` (preselection), `step?` = `title` (default) \| `quantity`. **Title step**: title field (autofocus), compact optional container/location pickers with inline **Create "…"**; **Next** disabled while title blank. **Quantity step**: number field prefilled `1`, −/+ steppers; **Save** → inserts item, then `replaceUrl` → `/items/:id`. Back from quantity → title with the entire draft intact; Next restores the entered quantity. Back from title or Cancel on either step → discard item draft, return to previous screen. Confirmed inline records remain. | Next, Save, Back, Cancel | FR-001, FR-003, FR-010, FR-018, US1-1/2, US2-6, SC-001 |
| `/items/:itemId` | Internal | Item detail: image (or **Take photo** / **Choose picture**), title, description, quantity with **Use one** / **Restock one** and **Adjust…** (bottom sheet: Use n / Restock n / Set to v), container picker, own-location picker (with inline create), resolved location with source. Inline editing; each confirmed field change is persisted before display. **Add another** → `/items/new?containerId=…&locationId=…` (current values). **Delete** (confirm dialog) → back to previous list. Unknown id → "Item not found". | Use/restock, Adjust, Edit, Add another, Delete | FR-005–FR-009, FR-014–FR-016, US1-3..10, US2-1..8 |
| `/containers` | Internal | Container list: name, location, item count. Docked **New container** (dialog: name, optional location). | Create | FR-012 |
| `/containers/:containerId` | Internal | Container inventory: name, location (editable), items with thumbnail, title, quantity, use/restock. Actions: **Add item here** → `/items/new?containerId=:containerId`; **Labels ▸** menu → *Print inventory list* / *Print QR label*; **Rename**, **Change location**, **Delete** (confirm with affected item count). Unknown id → **Container not found** state (see [deeplink.md](./deeplink.md) §Not found). | Use/restock, Add item here, Labels, Rename, Move, Delete | FR-010, FR-012, FR-017, FR-019, FR-021, FR-031, US2-4, US4 |
| `/containers/:containerId/labels/list` | Stable | Inventory-list print preview ([labels.md](./labels.md) §Inventory list). Buttons: **Print**, **Save / Share PDF**, **Back**. | Print, Save/Share | FR-027, FR-032, US4-1/6, SC-009 |
| `/containers/:containerId/labels/qr` | Stable | QR-label print preview ([labels.md](./labels.md) §QR label). Same buttons. | Print, Save/Share | FR-028, FR-029, FR-032, US4-2/6 |
| `/locations` | Internal | Location list: name, container count, item count. Docked **New location**. | Create | FR-013 |
| `/locations/:locationId` | Internal | Location view: containers at this location; items whose **resolved** location is this location (with source). **Rename**, **Delete** (confirm with counts per data-model V-L2). | Use/restock on items, **Add item here** → `/items/new?locationId=:locationId` (own location), Rename, Delete | FR-013, FR-020, FR-021, US3-5 |
| `/search?q=` | Stable | Unified search, results grouped **Items / Containers / Locations** with kind labels. Item rows: quantity, container, resolved location, **Use one** / **Restock one** inline. Selecting a container/location/item opens its screen. No results → "Nothing found for 'q'" + **Add item 'q'** → `/items/new?title=q`. | Use/restock, open result, add from term | FR-022–FR-026, US3-1..7, SC-004 |
| `/scan` | Stable | In-app QR scanner (rear camera viewfinder). On a decoded deeplink → navigate to `/containers/:id` (replaceUrl). Non-app QR → "Not a Workshop Inventory label". Camera denied/unavailable → explanation + **Scan from photo**. | Scan, Scan from photo | FR-029, SC-003, research R7 |
| `/c/:containerId` | **Frozen** | Deeplink entry. Resolves the container: exists → `replaceUrl` to `/containers/:containerId`; missing → "Container not found" state (or the iOS-Safari guidance state). Full behaviour: [deeplink.md](./deeplink.md). | — | FR-029–FR-031, US4-3..5, SC-006 |
| `/about` | Internal | App version, local-only data loss warning, deleted text retained in event history, storage persistence status (`navigator.storage.persisted()`), **Install app** (Chromium `beforeinstallprompt`) or iOS "Add to Home Screen" instructions. | Install | research R4, R11 |
| `**` | Internal | "Page not found" with link to `/items`. | — | — |

## Interaction-count contract (verified at review, constitution Workflow gate)

Counted from the stated starting screen; typing a title/amount counts as part of the
field interaction.

| Flow | Path | Interactions | Target |
|---|---|---|---|
| Add item with default quantity | `/items` → **Add item** (1) → type title + **Next** (2) → **Save** (3) | 3 | SC-001 ≤ 3 |
| Add another to same container | `/items/:id` → **Add another** (1) → title + **Next** (2) → **Save** (3) | 3 per item | SC-002 (10 items < 2 min) |
| Use one, item visible | **Use one** (1) | 1 | SC-003, FR-005 |
| Use one from a label (Android, OS camera) | scan → container opens; **Use one** (1) | 1 after scan | SC-003 ≤ 3 |
| Use one from a label (in-app, any OS) | **Scan** tab (1) → point camera (auto) → **Use one** (2) | 2 | SC-003 ≤ 3 |
| Reverse latest eligible count | Tap **Undo** in the confirmation bar | 1 optional | FR-036 |
| Adjust by amount / set exact | **Adjust…** (1) → choose Use/Restock/Set + type amount (2) → **Apply** (3) | 3 | FR-006 ≤ 3 |
| Print inventory list | `/containers/:id` → **Labels** (1) → *Print inventory list* (2) → **Print** (3) → OS dialog **Print** (4) | 4 | SC-009 ≤ 4 |
| Print on iOS standalone | **Labels** (1) → *Print …* (2) → **Print** = PDF share sheet (3) → **Print** in sheet (4) | 4 (+ AirPrint confirm handled by OS) | SC-009 ≤ 4 |

## Navigation/back behaviour

- `/items/new` → save uses `replaceUrl`, so Back from the new item's detail returns to the
  screen where adding started, not to the wizard.
- `/c/:id` and `/scan` → container use `replaceUrl`, so Back does not loop into the
  scanner/deeplink resolver.
- Print preview routes have a visible **Back** button (the print CSS hides it).
