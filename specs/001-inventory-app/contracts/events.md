# Contract: Domain Events (catalog, rules, versioning)

**Feature**: [../spec.md](../spec.md) (FR-001–FR-021, FR-033) |
**Schema**: [events.proto](./events.proto) (package `workshop.inventory.events.v1`) |
**Storage / replay**: [../data-model.md](../data-model.md) §Event store |
**Research**: [../research.md](../research.md) R17, R18

Every change to inventory data is expressed as one or more **events**. Events are
appended to a local, append-only log and are the only source of truth; `items`,
`containers` and `locations` are **projections** derived from the log. This contract
is what a future sync / multi-user specification will build on, so it is treated as
**frozen-additive**: once an event has been written on a device it must be decodable
for the life of the data.

```text
UI action ──► Command ──► decide(state, command) ──► Event[] | Rejection
                                     │ (pure)
                                     ▼
          one strict rw transaction: append envelopes ─► evolve(projection, event) ─► commit
                                                                                │
                              liveQuery re-emits committed projections ◄────────┘ (UI shows success only now)
```

## Envelope fields (`EventEnvelope`)

| Field | Type | Rule |
|---|---|---|
| `event_id` | UUID v4 string | Unique per event; idempotency key (E-4). |
| `entity_type` | `EntityType` | `ITEM` / `CONTAINER` / `LOCATION`; MUST match the payload's aggregate. |
| `entity_id` | UUID v4 string | Aggregate id = projected entity id; container id = permanent deeplink id. |
| `sequence` | `uint32` | 1 for the creating event, then +1 per event of that aggregate, no gaps (E-3). |
| `type` | `EventType` | Equals the populated `payload` case (E-2); stored as an index column. |
| `schema_version` | `uint32` | Payload schema revision the writer used; `1` for all v1 events. |
| `occurred_at` | `google.protobuf.Timestamp` | Device time of user confirmation; informational only (never used for ordering). |
| `correlation_id` | UUID v4 string | Shared by all events of one command (one transaction). |
| `payload` | `oneof` | Exactly one event message. |

Fields 9–15 of the envelope are reserved-by-convention for future sync metadata (actor,
device, causation). They are **not** defined in v1 (YAGNI, constitution V).

## Event catalog

`decide` checks preconditions against the **current committed projection inside the
same transaction**. A rejected command writes nothing and the UI shows the message from
[../data-model.md](../data-model.md). A command that would not change anything (e.g.
renaming to the same name) emits **no** event.

### Item aggregate

| Command (UI action) | Event(s) emitted | Preconditions (`decide`) | Projection effect (`evolve`) | Spec |
|---|---|---|---|---|
| `CreateItem` (wizard **Save**) | `ItemCreated{title, description?, quantity, container_id?, location_id?}` seq 1 | title trimmed non-empty (V-I1); `0 ≤ quantity ≤ 999,999`; referenced container/location exist (V-I2) | insert item row, `version = 1`, `createdAt = updatedAt = occurred_at` | FR-001, FR-003, FR-010 |
| `ChangeItemTitle` | `ItemTitleChanged{title}` | non-empty after trim; differs from current | set title | FR-008 |
| `ChangeItemDescription` | `ItemDescriptionChanged{description?}` | trimmed; empty → unset | set / clear description | FR-002, FR-008 |
| `UseItem(n)` (Use one = n 1) | `ItemQuantityAdjusted{kind USE, delta −n, quantity_after}` | `1 ≤ n`; `q − n ≥ 0` else "Out of stock" / "Only q in stock" | `quantity += delta` (assert = `quantity_after`, P-3) | FR-005, FR-006, US1-8 |
| `RestockItem(n)` (Restock one = n 1) | `ItemQuantityAdjusted{kind RESTOCK, delta +n, quantity_after}` | `1 ≤ n`; `q + n ≤ 999,999` | same | FR-005, FR-006 |
| `SetItemQuantity(v)` | `ItemQuantitySet{quantity v}` | `0 ≤ v ≤ 999,999` (parser: data-model §Quantity); `v ≠ q` | `quantity = v` | FR-006, FR-008 |
| `AssignItemContainer(c?)` | `ItemContainerChanged{container_id?, reason USER}` | container exists (or unset); differs | set / clear `containerId` | FR-014 |
| `SetItemLocation(l?)` | `ItemLocationChanged{location_id?, reason USER}` | location exists (or unset); differs | set / clear own `locationId` | FR-015 |
| `SetItemImage(image)` | `ItemImageSet{image: ImageRef}` | both blobs present in `blobs` (written in the same tx) | set `image`; old blobs deleted if unreferenced (data-model §Blobs) | FR-002, FR-007 |
| `RemoveItemImage` | `ItemImageRemoved{}` | item has an image | `image = null`; blobs deleted if unreferenced | FR-007 |
| `DeleteItem` (confirmed) | `ItemDeleted{}` (terminal) | item exists; UI confirmation given (FR-008) | delete row; its blobs deleted if unreferenced | FR-008 |

### Undo a count change

FR-036 reuses existing commands; it is not history editing or a new wire type. After
commit, retain a single transient offer per app window: item ID, committed item version,
before/after quantity, original operation and expiry. Replace on the next committed count
change. Never offer on no-op, rejected write, wizard input, initial quantity or Undo.

Claim the offer once on activation. In the same strict write transaction, require a live
item at that exact version and after-quantity. Reject a stale, missing or duplicate claim
without appending; show the latest committed state. For Use/Restock apply the inverse
positive amount via Restock/Use; for Set use `SetItemQuantity(before)`. Apply normal
bounds, append with a fresh command correlation ID and next sequence, and acknowledge
only on commit. On abort preserve the previously confirmed count and report failure.
Expiry or reload drops only the offer. Test concurrent tabs, rapid taps, double activation,
reopen and replay. Direct adjustment remains available after expiry.

### Container aggregate

| Command | Event(s) emitted (one transaction, one `correlation_id`) | Preconditions | Projection effect | Spec |
|---|---|---|---|---|
| `CreateContainer` (list action bar or picker inline **Create "…"**) | `ContainerCreated{name, location_id?}` seq 1 | name non-empty (V-C1); location exists | insert row | FR-012, FR-018 |
| `RenameContainer` | `ContainerRenamed{name}` | non-empty, differs | set name (deeplink unaffected, D-2) | FR-012, FR-030 |
| `ChangeContainerLocation(l?)` | `ContainerLocationChanged{location_id?, reason USER}` | location exists (or unset); differs | set / clear `locationId`; inheriting items follow automatically (computed) | FR-012, FR-017 |
| `DeleteContainer` (confirmed with item count) | N × `ItemContainerChanged{container_id unset, reason CONTAINER_DELETED}` (one per item in it, each on its item stream) **then** `ContainerDeleted{}` (terminal) | container exists | unassign items; delete container row. **No item is ever deleted.** | FR-021, V-C2 |

### Location aggregate

| Command | Event(s) emitted (one transaction, one `correlation_id`) | Preconditions | Projection effect | Spec |
|---|---|---|---|---|
| `CreateLocation` | `LocationCreated{name}` seq 1 | name non-empty (V-L1) | insert row | FR-013, FR-018 |
| `RenameLocation` | `LocationRenamed{name}` | non-empty, differs | set name | FR-013 |
| `DeleteLocation` (confirmed with counts) | `ItemLocationChanged{unset, reason LOCATION_DELETED}` per direct item, `ContainerLocationChanged{unset, reason LOCATION_DELETED}` per container, **then** `LocationDeleted{}` (terminal) | location exists | clear references; delete location row | FR-021, V-L2 |

Not events (by design): add-item **drafts** (memory only, never persisted), search
queries, label generation/printing, scans, navigation. They do not change inventory
state.

## Rules (tested)

- **E-1 Durable before shown**: all events of a command, their projection updates and
  any new blobs are written in **one** Dexie `rw` transaction with
  `chromeTransactionDurability: 'strict'`; the UI reports success only after the
  transaction's `complete` (FR-033, constitution III). Abort → nothing persisted.
- **E-2 Type consistency**: `type` equals the `payload` oneof case and `entity_type`
  equals the payload's aggregate; violations are rejected at append.
- **E-3 Contiguous per-aggregate sequence**: first event of an entity has `sequence = 1`
  and is its `*Created` event; each next event has `projection.version + 1`;
  `(entity_id, sequence)` is unique (unique compound index). No event after a terminal
  `*Deleted`.
- **E-4 Idempotent append**: appending an envelope whose `event_id` already exists is a
  no-op (unique index, duplicate ignored, projection not re-applied). This is the hook
  that makes future re-delivery during sync safe.
- **E-5 Immutability**: stored events are never updated or deleted in v1 (no
  compaction). Canonical storage is the protobuf **binary** encoding of the envelope.
- **E-6 Whole, non-negative quantities**: `uint32` on the wire; `decide` guarantees
  `0 ≤ q ≤ 999,999` after every event; `evolve` asserts it.
- **E-7 Tx-safe preparation**: everything asynchronous that is not an IndexedDB call
  (image decode/downscale, `crypto.subtle.digest`) happens **before** the transaction
  opens; inside it only Dexie calls and synchronous pure code (decide, encode, evolve)
  run — an `await` on a foreign promise would auto-commit an IndexedDB transaction early.
- **P-1 Deterministic replay**: `rebuild(log)` (fold `evolve` over events ordered by log
  position) produces projections deep-equal to the live projections. `evolve` reads no
  clock, randomness or environment — all such values come from the envelope.
- **P-2 Projections are disposable**: they can be dropped and rebuilt from the log at any
  time (projector version bump, integrity failure) without data loss.
- **P-3 Quantity integrity**: for `ItemQuantityAdjusted`, `previous + delta =
  quantity_after`; a mismatch during replay is an integrity error (test failure; never
  silently corrected).
- **P-4 Single location resolution**: projections store only ids; whereabouts are always
  computed by `resolveLocation()` (constitution IV). Unknown referenced ids resolve as
  "none" (defensive; cannot occur through v1 commands).

## Versioning & evolution

- The build uses `proto/workshop/inventory/events/v1/events.proto`; [events.proto](./events.proto)
  is its contract copy. Both files MUST be byte-identical and are changed in the same
  commit; `npm run proto:check` fails otherwise ([ci-cd.md](./ci-cd.md) §Event-contract check).
- Package `workshop.inventory.events.v1`; `buf lint` (STANDARD) and `buf breaking`
  (category `FILE`) against `main` run in CI ([ci-cd.md](./ci-cd.md)) — a PR that would
  break decoding of stored events fails.
- Allowed in v1: new optional fields, new event messages (new `oneof` case + new
  `EventType` value), new enum values. Removed fields/values become `reserved`.
- Semantic change of an existing event: new message or package `…events.v2` **plus an
  upcaster** `upcast(envelope) → current shape` applied before `evolve`;
  `schema_version` tells the reader which revision it got. Old events are never
  rewritten in place.
- Unknown fields written by a newer app version are preserved by protobuf-es on
  decode/re-encode (forward compatibility for mixed versions during future sync).
- Golden fixtures: one binary-encoded sample per v1 event type is committed as a test
  fixture and MUST keep decoding and projecting to the same result in every later
  version.

## Extension path: future multi-user / backend sync (NOT built in v1)

The log is designed to be the sync unit; nothing below is implemented now (constitution
V — no sync, accounts or multi-user features without a specification).

- Ship envelopes as-is (binary protobuf) — the same bytes that are stored locally.
- `event_id` → at-least-once delivery with idempotent append (E-4).
- `(entity_id, sequence)` → optimistic concurrency / conflict detection per aggregate;
  quantity changes are recorded as **deltas** so concurrent offline adjustments from two
  devices merge commutatively (the clamping rule at 0 is for the sync spec to define).
- Free envelope field numbers 9–15 → actor / device / causation metadata.
- Blobs are content-addressed (SHA-256) → transferable and deduplicated independently of
  events.
- A sync spec must additionally define: server ordering, conflict policy, dangling
  references after concurrent deletes, authentication — all out of scope here.
