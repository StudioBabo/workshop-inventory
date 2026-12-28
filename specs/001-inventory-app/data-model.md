# Data Model: Workshop Inventory App

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Research**: [research.md](./research.md) |
**Events**: [contracts/events.md](./contracts/events.md), [contracts/events.proto](./contracts/events.proto)

**Revision 2026-11-08 (PR #2 review)**: data handling is **event-driven**. The append-only
**event log** is the single source of truth; `items`, `containers` and `locations` are
**projections** derived from it (research R17). Image bytes live in content-addressed
**blobs** referenced by events (§Blobs). The entity fields, validation rules and derived
values below are unchanged in meaning — they now describe the *projected* state that
the UI reads and that `decide` validates commands against.

Storage: IndexedDB database **`workshop-inventory`**, accessed through Dexie 4
(research R3, R17). Projection timestamps are epoch milliseconds (`number`) taken from
the envelope's `occurred_at`. All IDs are lowercase UUID v4 strings from
`crypto.randomUUID()` (R15), immutable and never reused; content hashes (blob ids) are
lowercase hex SHA-256.

## Overview

```text
                 Command ──decide──► Event[] ──append──► events (append-only log, source of truth)
                                                    │
                                                 evolve (same transaction)
                                                    ▼
Projections:  Location 1 ──── 0..* Container   (Container.locationId → Location.id, optional)
              Location 1 ──── 0..* Item        (Item.locationId → Location.id, optional, "own location")
              Container 1 ─── 0..* Item        (Item.containerId → Container.id, optional)
              Item 0..* ───── 0..2 Blob        (Item.image.fullBlobId / thumbBlobId → Blob.id)

Derived (not stored): Quantity rules, Resolved Location, Container Label (LabelDocument), Search projection
```

Containers never contain containers (spec Assumption "No nesting").

---

## Event store (table `events`)

The log stores every `EventEnvelope` ([contracts/events.proto](./contracts/events.proto))
ever accepted on this device. Rules E-1…E-7 and P-1…P-4 are defined in
[contracts/events.md](./contracts/events.md) §Rules; this section defines how they are
stored and enforced.

| Column | Type | Rules |
|---|---|---|
| `pos` | `number` (auto-increment) | Primary key = **log position**; total local order of all events; replay order (P-1). Never reused. |
| `eventId` | `string` (UUID) | Unique index; idempotency key (E-4). |
| `entityType` | `number` (`EntityType`) | Copy of the envelope field (E-2). |
| `entityId` | `string` (UUID) | Aggregate id (= projected entity id; container id = permanent deeplink id). |
| `sequence` | `number` (uint32) | Per-aggregate sequence; `[entityId+sequence]` is a **unique** compound index (E-3). |
| `type` | `number` (`EventType`) | Index; equals the payload case (E-2). |
| `correlationId` | `string` (UUID) | Index; all events of one command share it. |
| `occurredAt` | `number` | Copy of `occurred_at` in ms (diagnostics only; never ordering). |
| `bytes` | `Uint8Array` | **Canonical record**: `toBinary(EventEnvelopeSchema, envelope)` (E-5). The other columns are an index over it and are written from the same in-memory envelope. |

**Dexie index spec**: `events: '++pos, &eventId, &[entityId+sequence], type, correlationId'`

**Append algorithm** (`EventStore.append`, runs only inside the command transaction):

1. For each envelope produced by `decide`: assert `type` == payload case and
   `entityType` == payload aggregate (E-2), else throw → transaction aborts.
2. `events.where('eventId').equals(id).count()` → if `> 0`, **skip** the envelope
   entirely (no row, no `evolve`) — idempotent append (E-4). The lookup is done
   explicitly; the implementation never relies on catching a `ConstraintError`
   (a failed IndexedDB request aborts the transaction by default).
3. Assert `sequence == (projection.version ?? 0) + 1`; `sequence == 1` only for a
   `*Created` event; no event for an entity without a projection row, i.e. after its
   terminal `*Deleted` (E-3). The unique `[entityId+sequence]` index is the backstop.
4. `events.add({ …indexColumns, bytes })`, then `evolve` the projection (below).

**Command transaction** (`CommandBus.execute(command)`, rules E-1, E-7):

```text
prepare (async, OUTSIDE any transaction): image decode/downscale, crypto.subtle.digest,
        command id = crypto.randomUUID()
db.transaction('rw', [events, items, containers, locations, blobs, meta], () => {
  state  = read current projection rows the command touches
  events = decide(state, command)            // pure; Rejection → throw → nothing written
  blobs.put(new blobs)                        // only for SetItemImage (§Blobs)
  for e of events: append(e); evolve(e)       // pure fold + Dexie writes
  delete blobs that became unreferenced       // §Blobs
  meta.lastPos = last pos
})                                            // Dexie chromeTransactionDurability: 'strict'
UI reports success only after the promise resolves (transaction `complete`) → liveQuery re-emits
```

- Inside the transaction only Dexie calls and synchronous pure code run (E-7):
  `decide`, `create(...)`, `toBinary`, `evolve`, `crypto.randomUUID()`,
  `timestampNow()`. Any `await` on a non-Dexie promise would auto-commit IndexedDB early.
- All events of one command share `correlation_id` and `occurred_at`.
- A command that changes nothing emits no event and writes nothing (events.md §catalog).
- **Durable before shown (E-1)**: events, projection updates and new blobs commit
  atomically with strict durability; the UI only renders projections through
  `liveQuery` (committed state). Abort → nothing persisted, UI unchanged, rejection
  message shown.
- **Immutability (E-5)**: no code path updates or deletes rows of `events` in v1 (no
  compaction, no snapshots — 5,000 items × a few dozen events stays in the low MB).

**Projections** (P-1, P-2):

- Every projection row carries `version` = `sequence` of the last event applied to it.
- `evolve(projectionRows, envelope) → projectionRows'` is pure: it reads no clock,
  randomness or environment; timestamps come from `occurred_at`.
- **Replay / rebuild** (`rebuild()`): one `rw` transaction — read all `events` ordered by
  `pos`, decode, `upcast` to the current shape, fold `evolve` from empty state in memory,
  verify P-3 for every `ItemQuantityAdjusted`, then clear and `bulkPut` `items`,
  `containers`, `locations` and write `meta`. Triggered on open when
  `meta.projectorVersion` ≠ the code's `PROJECTOR_VERSION` (projection shape or
  `evolve` changed) or `meta.lastPos` ≠ highest `events.pos` (defensive), and in tests.
  Normal start-up reads projections directly (no replay).
- Integrity failure during rebuild (P-3 mismatch, undecodable event, E-3 gap) aborts the
  rebuild transaction: the log and the previous projections stay untouched, `/about`
  shows "Data check failed — your data was not changed", and nothing is silently
  corrected.
- Test oracle (P-1): `deepEqual(rebuild(log), liveProjections)` after every e2e
  reliability run and in property tests over random command sequences.

**Quantity integrity (P-3)**: replaying `ItemQuantityAdjusted` asserts
`previous + delta == quantity_after` and `0 ≤ quantity_after ≤ 999,999`;
`ItemQuantitySet` asserts the range (E-6).

**Single location resolution (P-4)**: projections store ids only; whereabouts are always
computed by `resolveLocation()` (§Resolved Location). An id that does not resolve to a
row is treated as "none" (defensive; v1 commands cannot produce it because deletes
emit unassignment events first).

**Upcasting / versioning**: `upcast(envelope)` maps older `schema_version`s / messages to
the current shape before `evolve` (events.md §Versioning). In v1 it is the identity.
Committed golden fixtures (one binary event per v1 `EventType`) must keep decoding and
projecting identically.

## Table `meta`

| Key | Value | Use |
|---|---|---|
| `projection` | `{ projectorVersion: number, lastPos: number }` | Rebuild trigger and consistency check (above). Updated in every command transaction. |

**Dexie index spec**: `meta: 'key'`

## Blobs (table `blobs`)

Never persist the original upload or its metadata. Re-encode full image and thumbnail
from pixels. Test with a GPS-tagged JPEG and inspect both stored outputs for absence
of EXIF/GPS. Item deletion removes unreferenced images, not historical event text;
explain on `/about` that deleted titles/descriptions remain locally and clearing site
data or losing the device can destroy the entire inventory. This is not secure erasure.


Image bytes are never embedded in events (events.proto `ImageRef`). They are stored once,
**content-addressed**, and events carry only references.

| Field | Type | Required | Rules |
|---|---|---|---|
| `id` | `string` | yes | Primary key = lowercase hex **SHA-256** of the bytes (`crypto.subtle.digest`, computed before the transaction, E-7). Same bytes ⇒ same id ⇒ stored once (dedupe). |
| `data` | `Blob` | yes | JPEG. Full image: long edge ≤ 1600 px, quality ≈ 0.8; thumbnail: long edge ≤ 256 px, quality ≈ 0.7 (research R6; thumbnails used in lists, FR-019). |
| `mediaType` | `string` | yes | `"image/jpeg"` in v1 (Safari canvas cannot encode WebP). |
| `byteLength` | `number` | yes | Size of `data` (storage display on `/about`). |
| `createdAt` | `number` | yes | First write time. |

**Dexie index spec**: `blobs: 'id'`

**Rules**

- B-1 **Write with the referencing event**: `SetItemImage` writes both blobs
  (`blobs.put`, idempotent by hash) and the `ItemImageSet{ImageRef}` event in the **same**
  transaction; `decide` rejects the command unless both blob ids are present in that
  transaction. Capture cancel / permission denied / decode failure → no command, item
  unaffected (edge case "Image problems").
- B-2 **Reference, not bytes**: `ImageRef{full_blob_id, thumb_blob_id, media_type, width,
  height}` is copied into the item projection's `image`; the item's `blobIds` (multi-entry
  index) lists both ids.
- B-3 **Cleanup when unreferenced**: in the transaction of `ItemImageSet` (replacing an
  image), `ItemImageRemoved` and `ItemDeleted`, every blob id that was referenced by the
  item before the event is deleted iff `items.where('blobIds').equals(id).count() === 0`
  after `evolve` (another item may share identical bytes). A defensive sweep on app
  start deletes blobs referenced by no item (cannot normally occur — B-1 and B-3 are
  atomic).
- B-4 Display via `URL.createObjectURL(blob.data)`, revoked on component destroy. List
  and search queries never read `blobs` (fast search and start-up, research R6).
- B-5 Replay (P-1) does not read blobs; projections only copy `ImageRef`s. Bytes of
  images that were replaced or deleted are not retained in v1 (a future sync spec may
  change retention before cleanup).

---

## Projection: Item (table `items`)

| Field | Type | Required | Rules |
|---|---|---|---|
| `id` | `string` (UUID) | yes | Primary key = `entity_id`; immutable. |
| `version` | `number` | yes | `sequence` of the last applied event (E-3); `1` after `ItemCreated`. |
| `title` | `string` | yes | Stored trimmed; MUST be non-empty after `trim()` (FR-002, edge case "Missing title" — whitespace-only = missing). Duplicates allowed. No maximum length in the spec; UI truncates long titles with ellipsis. |
| `description` | `string \| null` | no | Free text; trimmed; empty → `null` (event field unset) (FR-002). Searchable (FR-022). |
| `quantity` | `number` | yes | Whole number, `0 ≤ quantity ≤ MAX_QUANTITY` (999,999) (FR-004, SC-008). See §Quantity. New items default to `1` (FR-003). |
| `containerId` | `string \| null` | no | References an existing `Container.id` or `null` (FR-014). At most one container. |
| `locationId` | `string \| null` | no | The item's **own** location; references an existing `Location.id` or `null` (FR-015). |
| `image` | `{ fullBlobId, thumbBlobId, mediaType, width, height } \| null` | no | Copy of the last `ItemImageSet.image`; `null` after `ItemImageRemoved` (§Blobs). At most one image (spec Assumption). |
| `blobIds` | `string[]` | yes | `[]` or `[fullBlobId, thumbBlobId]`; multi-entry index for B-3. |
| `createdAt` | `number` | yes | `occurred_at` of `ItemCreated`. |
| `updatedAt` | `number` | yes | `occurred_at` of the last applied event (incl. quantity adjustments). |

**Dexie index spec**: `items: 'id, containerId, locationId, *blobIds'`

Producing events: `ItemCreated`, `ItemTitleChanged`, `ItemDescriptionChanged`,
`ItemQuantityAdjusted`, `ItemQuantitySet`, `ItemContainerChanged`,
`ItemLocationChanged`, `ItemImageSet`, `ItemImageRemoved`, `ItemDeleted`
([contracts/events.md](./contracts/events.md) §Item aggregate).

**Validation rules** (checked by `decide` against the committed projection inside the
command transaction; a rejection writes nothing)
- V-I1 Save is rejected if `title.trim() === ''` → message "Title is required".
- V-I2 `containerId` / `locationId` MUST reference existing projection rows at command
  time; otherwise the command is rejected.
- V-I3 `quantity` MUST satisfy §Quantity rules.
- V-I4 Deleting an item requires explicit confirmation (FR-008); `ItemDeleted` removes
  the row, and its blobs are deleted in the same transaction if unreferenced (B-3).

## Projection: Container (table `containers`)

| Field | Type | Required | Rules |
|---|---|---|---|
| `id` | `string` (UUID) | yes | Primary key = `entity_id`; **permanent deeplink identity** (FR-030). Never changes on rename/move/content change; never reused after deletion. |
| `version` | `number` | yes | Last applied `sequence`. |
| `name` | `string` | yes | Trimmed, non-empty (FR-012). Duplicates allowed (pickers/search show location for context). |
| `locationId` | `string \| null` | no | At most one location (FR-012); references existing `Location.id`. |
| `createdAt` / `updatedAt` | `number` | yes | From `occurred_at`. |

**Dexie index spec**: `containers: 'id, locationId'`

**Rules**
- V-C1 Name required (whitespace-only rejected).
- V-C2 **Delete container** (FR-021): confirmation states `N` = count of items with
  `containerId = id`. On confirm, **one** command transaction emits
  `ItemContainerChanged{container_id unset, reason CONTAINER_DELETED}` for each of those
  items, then `ContainerDeleted{}`. Items are never deleted. Items that relied on the
  container's location now resolve to "no location known".
- V-C3 `ContainerLocationChanged` updates only the container row; items without their own
  location pick up the change automatically because resolution is computed, not stored
  (FR-017).

## Projection: Location (table `locations`)

| Field | Type | Required | Rules |
|---|---|---|---|
| `id` | `string` (UUID) | yes | Primary key = `entity_id`. |
| `version` | `number` | yes | Last applied `sequence`. |
| `name` | `string` | yes | Trimmed, non-empty (FR-013). Duplicates allowed. |
| `createdAt` / `updatedAt` | `number` | yes | From `occurred_at`. |

**Dexie index spec**: `locations: 'id'`

**Rules**
- V-L1 Name required.
- V-L2 **Delete location** (FR-021): confirmation states
  - `itemsDirect` = items with `locationId = id`,
  - `containers` = containers with `locationId = id`,
  - `itemsInherited` = items with `locationId = null` in one of those containers
    (their resolved location changes too).
  Wording: "Remove location 'X'? 3 items and 2 containers use it (5 more items inherit it
  through those containers). No items will be deleted." On confirm, **one** command
  transaction emits `ItemLocationChanged{unset, reason LOCATION_DELETED}` per direct
  item, `ContainerLocationChanged{unset, reason LOCATION_DELETED}` per container, then
  `LocationDeleted{}`.

---

## Value object: Quantity (rules, not a table)

`MAX_QUANTITY = 999_999` (spec: "at least 999,999" — this bound satisfies it).

| Operation | Input | Event | Result | Rejection (no event, value unchanged, user informed) |
|---|---|---|---|---|
| `useOne` | — | `ItemQuantityAdjusted{USE, −1, q−1}` | `q − 1` | `q = 0` → "Out of stock" (US1-8) |
| `restockOne` | — | `ItemQuantityAdjusted{RESTOCK, +1, q+1}` | `q + 1` | `q = MAX` → "Maximum quantity reached" |
| `use(n)` | `n` integer, `1 ≤ n ≤ MAX` | `ItemQuantityAdjusted{USE, −n, q−n}` | `q − n` | `q − n < 0` → "Only q in stock" (edge case "Quantity floor") |
| `restock(n)` | `n` integer, `1 ≤ n ≤ MAX` | `ItemQuantityAdjusted{RESTOCK, +n, q+n}` | `q + n` | `q + n > MAX` |
| `set(v)` | `v` integer, `0 ≤ v ≤ MAX` | `ItemQuantitySet{v}` (none if `v = q`) | `v` | out of range |

**Input parsing** (manual entry, edge case "Invalid quantity input"): accept only strings
matching `^\d+$` after trimming (no sign, decimal separator, exponent, or spaces inside);
anything else → "Enter a whole number from 0 to 999,999"; previous value kept.

**Concurrency / rapid taps** (edge case "Rapid repeated taps"): every adjustment is its
own command transaction over `events` + `items` that reads the current committed
projection, decides against it and appends one event with `sequence = version + 1`.
IndexedDB serializes overlapping `rw` transactions on the same stores, so `k` taps
produce exactly `k` contiguous events and change the quantity by exactly `k` (bounded by
the floor). Controls stay enabled between taps; the displayed value is the committed
projection from `liveQuery` (FR-033).

**States**: `inStock (q > 0)` ⇄ `outOfStock (q = 0)`; `outOfStock` is visually indicated by
text + icon (FR-011).

## Derived: Resolved Location (single shared function)

```text
resolveLocation(item, containersById, locationsById) →
  if item.locationId != null and locationsById has it          → { location, source: 'own' }
  else if item.containerId != null
       and container.locationId != null and locationsById has it → { location, source: 'container' }
  else                                                          → { location: null, source: 'none' }
```

- Used **everywhere** whereabouts are shown, searched or printed: item detail, container
  inventory, location view, search results, inventory-list label (FR-016, Principle IV,
  rule P-4).
- UI shows `source` (e.g. "Garage – Shelf 3 · from Box A" vs. own location; "No location
  known" for `none`) (FR-016, US2-8).
- **Location view** (FR-020) for location `L`: containers with `locationId = L` **plus**
  items whose resolved location is `L` (`own = L`, or `none-own` and container at `L`).

## Derived: Container Label (`LabelDocument`, not persisted)

Built on demand from committed projections at generation time; spec Assumption
"Inventory list is a snapshot". Label generation is **not** an event (it changes no
inventory state). Full output contract: [contracts/labels.md](./contracts/labels.md).

| Variant | Fields |
|---|---|
| `InventoryListLabel` | `kind: 'inventory-list'`, `containerId`, `containerName`, `locationText` (resolved container location name or "No location"), `generatedAt` (number), `items: { title, quantity, locationName: string or null, source: own / container / none }[]` sorted by title (collator), `empty: boolean` |
| `QrLabel` | `kind: 'qr'`, `containerId`, `containerName`, `deeplinkUrl` (production: `https://softroad.ch/c/<containerId>`, see [contracts/deeplink.md](./contracts/deeplink.md)), `qrMatrix` (ECC M, from `qrcode.create`) |

Resolve each inventory row once at preview open (P-4). Copy the location name and source,
not a live reference. The QR variant carries no item data.

## Transient: Add-item draft (memory only, never persisted, never an event)

```text
Draft { title: string; quantityInput: string = "1"; containerId: string|null; locationId: string|null }

[start] → TitleStep --next (title valid)--> QuantityStep --save--> Saved (one command tx: ItemCreated)
              │  ▲                              │
              │  └──────────back────────────────┘
              └──back/cancel/app closed──> Discarded (nothing written)
```

- Back from quantity returns to title with **all** fields intact, including raw quantity
  input. Next restores it. Validate and convert to a whole number before committing.
  Cancel on either step, Back from title or closing the app discards the item draft.
- Preselection: `containerId`/`locationId` come from the route query (add from container
  inventory, FR-010; "add another" from item detail, FR-009) — see
  [contracts/routes.md](./contracts/routes.md).
- Inline-created containers/locations (FR-018) are themselves confirmed changes
  (`ContainerCreated` / `LocationCreated` commands) and are persisted immediately when
  created in the picker; cancelling the draft afterwards discards only the item.

## Schema & migrations

```text
db.version(1).stores({
  events:     '++pos, &eventId, &[entityId+sequence], type, correlationId',
  items:      'id, containerId, locationId, *blobIds',
  containers: 'id, locationId',
  locations:  'id',
  blobs:      'id',
  meta:       'key',
});
```

Database options: `chromeTransactionDurability: 'strict'` (research R3). The Nov 3 CRUD
schema (`itemImages`, `hasImage`) was never shipped and is replaced by this v1 schema.

- **Event schema changes** follow events.md §Versioning (additive protobuf changes,
  `buf breaking` in CI, upcasters); stored events are never rewritten.
- **Projection shape / `evolve` changes** bump `PROJECTOR_VERSION` → projections are
  rebuilt from the log on next open (P-2); no data migration code for projections.
- **IndexedDB store/index changes** add `db.version(n)` with an `upgrade()`; `events` and
  `blobs` are never dropped.

## Search projection (in-memory, derived)

```text
ItemHit      { kind: 'item', id, title, quantity, containerName|null, resolved: ResolvedLocation, thumbBlobId|null }
ContainerHit { kind: 'container', id, name, locationName|null, itemCount }
LocationHit  { kind: 'location', id, name, containerCount, itemCount }
```

Built from the `items` / `containers` / `locations` projections (never from the log).
Match key: `normalize(s) = s.normalize('NFC').toLocaleLowerCase()`; hit if
`normalize(field).includes(normalize(query.trim()))` — items on title or description,
containers/locations on name (FR-022–FR-024). Empty query → no grouped results (lists are
shown instead). No current inventory field holding user data is excluded from search
except images and quantities (not textual) — Principle II. The event log's **history**
(previous titles, past adjustments) is internal persistence, not shown anywhere in v1
(spec Assumption "no history log of adjustments") and therefore not searched — justified
in [plan.md](./plan.md) §Constitution Check.
