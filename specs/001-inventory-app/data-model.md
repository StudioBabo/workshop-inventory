# Data Model: Workshop Inventory App

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Research**: [research.md](./research.md)

Storage: IndexedDB database **`workshop-inventory`**, accessed through Dexie 4
(research R3). All timestamps are epoch milliseconds (`number`). All IDs are lowercase
UUID v4 strings from `crypto.randomUUID()` (R15), immutable and never reused.

## Overview

```text
Location 1 ──── 0..* Container        (Container.locationId → Location.id, optional)
Location 1 ──── 0..* Item             (Item.locationId → Location.id, optional, "own location")
Container 1 ─── 0..* Item             (Item.containerId → Container.id, optional)
Item 1 ──────── 0..1 ItemImage        (ItemImage.itemId = Item.id)

Derived (not stored): Quantity rules, Resolved Location, Container Label (LabelDocument)
```

Containers never contain containers (spec Assumption "No nesting").

---

## Entity: Item (table `items`)

| Field | Type | Required | Rules |
|---|---|---|---|
| `id` | `string` (UUID) | yes | Primary key; immutable. |
| `title` | `string` | yes | Stored trimmed; MUST be non-empty after `trim()` (FR-002, edge case "Missing title" — whitespace-only = missing). Duplicates allowed. No maximum length in the spec; UI truncates long titles with ellipsis. |
| `description` | `string \| null` | no | Free text; trimmed; empty string stored as `null` (FR-002). Searchable (FR-022). |
| `quantity` | `number` | yes | Whole number, `0 ≤ quantity ≤ MAX_QUANTITY` (999,999) (FR-004, SC-008). See §Quantity. New items default to `1` (FR-003). |
| `containerId` | `string \| null` | no | References an existing `Container.id` or `null` (FR-014). At most one container. |
| `locationId` | `string \| null` | no | The item's **own** location; references an existing `Location.id` or `null` (FR-015). |
| `hasImage` | `boolean` | yes | `true` iff a row exists in `itemImages` for this item; written in the same transaction as the image row. |
| `createdAt` | `number` | yes | Set once at creation. |
| `updatedAt` | `number` | yes | Set on every confirmed change incl. quantity adjustments. |

**Dexie index spec**: `items: 'id, containerId, locationId'`

**Validation rules**
- V-I1 Save is rejected if `title.trim() === ''` → message "Title is required"; nothing is
  written.
- V-I2 `containerId` / `locationId` MUST reference existing rows at write time (checked
  inside the same transaction); otherwise the write is rejected.
- V-I3 `quantity` MUST satisfy §Quantity rules.
- V-I4 Deleting an item requires explicit confirmation (FR-008) and deletes its
  `itemImages` row in the same transaction.

## Entity: ItemImage (table `itemImages`)

At most one per item (FR-002, spec Assumption "One image per item"). Kept separate so
list/search queries never load blobs (research R6).

| Field | Type | Required | Rules |
|---|---|---|---|
| `itemId` | `string` | yes | Primary key; equals `Item.id`. |
| `full` | `Blob` | yes | JPEG, long edge ≤ 1600 px, quality ≈ 0.8. |
| `thumb` | `Blob` | yes | JPEG, long edge ≤ 256 px, quality ≈ 0.7 (used in lists, FR-019). |
| `width` / `height` | `number` | yes | Pixel size of `full`. |
| `updatedAt` | `number` | yes | — |

**Dexie index spec**: `itemImages: 'itemId'`

**Rules**: Replace = overwrite row (FR-007); remove = delete row and set
`Item.hasImage = false` in the same transaction. Capture cancel / permission denied /
decode failure → no write, item unaffected.

## Entity: Container (table `containers`)

| Field | Type | Required | Rules |
|---|---|---|---|
| `id` | `string` (UUID) | yes | Primary key; **permanent deeplink identity** (FR-030). Never changes on rename/move/content change; never reused after deletion. |
| `name` | `string` | yes | Trimmed, non-empty (FR-012). Duplicates allowed (pickers/search show location for context). |
| `locationId` | `string \| null` | no | At most one location (FR-012); references existing `Location.id`. |
| `createdAt` / `updatedAt` | `number` | yes | — |

**Dexie index spec**: `containers: 'id, locationId'`

**Rules**
- V-C1 Name required (whitespace-only rejected).
- V-C2 **Delete container** (FR-021): confirmation states `N` = count of items with
  `containerId = id`. On confirm, one `rw` transaction over `containers` + `items`:
  delete the container; set `containerId = null` on those items. Items are never deleted.
  Items that relied on the container's location now resolve to "no location known".
- V-C3 Changing `locationId` updates only the container row; items without their own
  location pick up the change automatically because resolution is computed, not stored
  (FR-017).

## Entity: Location (table `locations`)

| Field | Type | Required | Rules |
|---|---|---|---|
| `id` | `string` (UUID) | yes | Primary key. |
| `name` | `string` | yes | Trimmed, non-empty (FR-013). Duplicates allowed. |
| `createdAt` / `updatedAt` | `number` | yes | — |

**Dexie index spec**: `locations: 'id'`

**Rules**
- V-L1 Name required.
- V-L2 **Delete location** (FR-021): confirmation states
  - `itemsDirect` = items with `locationId = id`,
  - `containers` = containers with `locationId = id`,
  - `itemsInherited` = items with `locationId = null` in one of those containers
    (their resolved location changes too).
  Wording: "Remove location 'X'? 3 items and 2 containers use it (5 more items inherit it
  through those containers). No items will be deleted." On confirm, one `rw` transaction
  over `locations` + `items` + `containers`: delete the location; set `locationId = null`
  on the direct items and on the containers.

---

## Value object: Quantity (rules, not a table)

`MAX_QUANTITY = 999_999` (spec: "at least 999,999" — this bound satisfies it).

| Operation | Input | Result | Rejection (value unchanged, user informed) |
|---|---|---|---|
| `useOne` | — | `q − 1` | `q = 0` → "Out of stock" (US1-8) |
| `restockOne` | — | `q + 1` | `q = MAX` → "Maximum quantity reached" |
| `use(n)` | `n` integer, `1 ≤ n ≤ MAX` | `q − n` | `q − n < 0` → "Only q in stock" (edge case "Quantity floor") |
| `restock(n)` | `n` integer, `1 ≤ n ≤ MAX` | `q + n` | `q + n > MAX` |
| `set(v)` | `v` integer, `0 ≤ v ≤ MAX` | `v` | out of range |

**Input parsing** (manual entry, edge case "Invalid quantity input"): accept only strings
matching `^\d+$` after trimming (no sign, decimal separator, exponent, or spaces inside);
anything else → "Enter a whole number from 0 to 999,999"; previous value kept.

**Concurrency / rapid taps** (edge case "Rapid repeated taps"): every adjustment runs as
its own `rw` transaction on `items` that reads the current stored value, applies the
rule, and writes — IndexedDB serializes overlapping `rw` transactions on the same store,
so `k` taps change the quantity by exactly `k` (bounded by the floor). Controls stay
enabled between taps; the displayed value is the committed value from `liveQuery`
(FR-033).

**States**: `inStock (q > 0)` ⇄ `outOfStock (q = 0)`; `outOfStock` is visually indicated by
text + icon (FR-011).

## Derived: Resolved Location (single shared function)

```text
resolveLocation(item, containersById, locationsById) →
  if item.locationId != null                         → { location, source: 'own' }
  else if item.containerId != null
       and container.locationId != null              → { location, source: 'container' }
  else                                               → { location: null, source: 'none' }
```

- Used **everywhere** whereabouts are shown, searched or printed: item detail, container
  inventory, location view, search results, inventory-list label (FR-016, Principle IV).
- UI shows `source` (e.g. "Garage – Shelf 3 · from Box A" vs. own location; "No location
  known" for `none`) (FR-016, US2-8).
- **Location view** (FR-020) for location `L`: containers with `locationId = L` **plus**
  items whose resolved location is `L` (`own = L`, or `none-own` and container at `L`).

## Derived: Container Label (`LabelDocument`, not persisted)

Built on demand from committed state at generation time; spec Assumption "Inventory list
is a snapshot". Full output contract: [contracts/labels.md](./contracts/labels.md).

| Variant | Fields |
|---|---|
| `InventoryListLabel` | `kind: 'inventory-list'`, `containerId`, `containerName`, `locationText` (resolved container location name or "No location"), `generatedAt` (number), `items: { title, quantity }[]` sorted by title (collator), `empty: boolean` |
| `QrLabel` | `kind: 'qr'`, `containerId`, `containerName`, `deeplinkUrl` (see [contracts/deeplink.md](./contracts/deeplink.md)), `qrMatrix` (ECC M, from `qrcode.create`) |

## Transient: Add-item draft (memory only, never persisted)

```text
Draft { title: string; quantity: number = 1; containerId: string|null; locationId: string|null }

[start] → TitleStep --next (title valid)--> QuantityStep --save--> Saved (one rw tx: insert item)
              │  ▲                              │
              │  └──────────back────────────────┘
              └──back/cancel/app closed──> Discarded (nothing written)
```

- Preselection: `containerId`/`locationId` come from the route query (add from container
  inventory, FR-010; "add another" from item detail, FR-009) — see
  [contracts/routes.md](./contracts/routes.md).
- Inline-created containers/locations (FR-018) are themselves confirmed changes and are
  persisted immediately when created in the picker; cancelling the draft afterwards
  discards only the item.

## Schema & migrations

```text
db.version(1).stores({
  items:      'id, containerId, locationId',
  containers: 'id, locationId',
  locations:  'id',
  itemImages: 'itemId',
});
```

Future changes add `db.version(n)` with an `upgrade()` function; existing data is never
dropped. Database options: `chromeTransactionDurability: 'strict'` (research R3).

## Search projection (in-memory, derived)

```text
ItemHit      { kind: 'item', id, title, quantity, containerName|null, resolved: ResolvedLocation, thumbAvailable }
ContainerHit { kind: 'container', id, name, locationName|null, itemCount }
LocationHit  { kind: 'location', id, name, containerCount, itemCount }
```

Match key: `normalize(s) = s.normalize('NFC').toLocaleLowerCase()`; hit if
`normalize(field).includes(normalize(query.trim()))` — items on title or description,
containers/locations on name (FR-022–FR-024). Empty query → no grouped results (lists are
shown instead). No inventory field holding user data is excluded from search except
images and quantities (not textual) — Principle II.
