import { clone, create, equals, toBinary } from '@bufbuild/protobuf';
import { timestampFromDate } from '@bufbuild/protobuf/wkt';
import { decodeEvent, encodeEvent } from './codec';
import itemCreated from './fixtures/item-created.bin' with { loader: 'binary' };
import itemTitleChanged from './fixtures/item-title-changed.bin' with { loader: 'binary' };
import itemDescriptionChanged from './fixtures/item-description-changed.bin' with { loader: 'binary' };
import itemQuantityAdjusted from './fixtures/item-quantity-adjusted.bin' with { loader: 'binary' };
import itemQuantitySet from './fixtures/item-quantity-set.bin' with { loader: 'binary' };
import itemContainerChanged from './fixtures/item-container-changed.bin' with { loader: 'binary' };
import itemLocationChanged from './fixtures/item-location-changed.bin' with { loader: 'binary' };
import itemImageSet from './fixtures/item-image-set.bin' with { loader: 'binary' };
import itemImageRemoved from './fixtures/item-image-removed.bin' with { loader: 'binary' };
import itemDeleted from './fixtures/item-deleted.bin' with { loader: 'binary' };
import containerCreated from './fixtures/container-created.bin' with { loader: 'binary' };
import containerRenamed from './fixtures/container-renamed.bin' with { loader: 'binary' };
import containerLocationChanged from './fixtures/container-location-changed.bin' with { loader: 'binary' };
import containerDeleted from './fixtures/container-deleted.bin' with { loader: 'binary' };
import locationCreated from './fixtures/location-created.bin' with { loader: 'binary' };
import locationRenamed from './fixtures/location-renamed.bin' with { loader: 'binary' };
import locationDeleted from './fixtures/location-deleted.bin' with { loader: 'binary' };
import {
  AssignmentChangeReason,
  EntityType,
  type EventEnvelope,
  EventEnvelopeSchema,
  EventType,
  QuantityAdjustmentKind,
} from './gen/workshop/inventory/events/v1/events_pb';

const ITEM_ID = '1b4e28ba-2fa1-4d3b-9c5d-0e8f7a6b5c4d';
const BOX_ID = '3f2b8c1e-9a4d-4f6b-8e21-5c7d0a9b1f34';
const LOCATION_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const CORRELATION_ID = '9d3f1c2a-5b6e-4a7d-8c9b-1a2b3c4d5e6f';

// Written by hand. The .bin files are committed and never regenerated (fixtures/README.md).
type Golden = [EventType, Uint8Array, EntityType, string, number, string, object];
const golden: Golden[] = [
  [EventType.ITEM_CREATED, itemCreated, EntityType.ITEM, ITEM_ID, 1, 'itemCreated', { title: 'M4 × 20 screws', description: 'Zinc plated', quantity: 50, containerId: BOX_ID, locationId: LOCATION_ID }],
  [EventType.ITEM_TITLE_CHANGED, itemTitleChanged, EntityType.ITEM, ITEM_ID, 2, 'itemTitleChanged', { title: 'M4 × 25 screws' }],
  [EventType.ITEM_DESCRIPTION_CHANGED, itemDescriptionChanged, EntityType.ITEM, ITEM_ID, 3, 'itemDescriptionChanged', { description: 'Stainless steel' }],
  [EventType.ITEM_QUANTITY_ADJUSTED, itemQuantityAdjusted, EntityType.ITEM, ITEM_ID, 4, 'itemQuantityAdjusted', { kind: QuantityAdjustmentKind.USE, delta: -12, quantityAfter: 38 }],
  [EventType.ITEM_QUANTITY_SET, itemQuantitySet, EntityType.ITEM, ITEM_ID, 5, 'itemQuantitySet', { quantity: 999_999 }],
  [EventType.ITEM_CONTAINER_CHANGED, itemContainerChanged, EntityType.ITEM, ITEM_ID, 6, 'itemContainerChanged', { reason: AssignmentChangeReason.CONTAINER_DELETED }],
  [EventType.ITEM_LOCATION_CHANGED, itemLocationChanged, EntityType.ITEM, ITEM_ID, 7, 'itemLocationChanged', { locationId: LOCATION_ID, reason: AssignmentChangeReason.USER }],
  [EventType.ITEM_IMAGE_SET, itemImageSet, EntityType.ITEM, ITEM_ID, 8, 'itemImageSet', { image: { fullBlobId: 'a1'.repeat(32), thumbBlobId: 'b2'.repeat(32), mediaType: 'image/jpeg', width: 1600, height: 1200 } }],
  [EventType.ITEM_IMAGE_REMOVED, itemImageRemoved, EntityType.ITEM, ITEM_ID, 9, 'itemImageRemoved', {}],
  [EventType.ITEM_DELETED, itemDeleted, EntityType.ITEM, ITEM_ID, 10, 'itemDeleted', {}],
  [EventType.CONTAINER_CREATED, containerCreated, EntityType.CONTAINER, BOX_ID, 1, 'containerCreated', { name: 'Box A', locationId: LOCATION_ID }],
  [EventType.CONTAINER_RENAMED, containerRenamed, EntityType.CONTAINER, BOX_ID, 2, 'containerRenamed', { name: 'Screw box' }],
  [EventType.CONTAINER_LOCATION_CHANGED, containerLocationChanged, EntityType.CONTAINER, BOX_ID, 3, 'containerLocationChanged', { reason: AssignmentChangeReason.LOCATION_DELETED }],
  [EventType.CONTAINER_DELETED, containerDeleted, EntityType.CONTAINER, BOX_ID, 4, 'containerDeleted', {}],
  [EventType.LOCATION_CREATED, locationCreated, EntityType.LOCATION, LOCATION_ID, 1, 'locationCreated', { name: 'Garage' }],
  [EventType.LOCATION_RENAMED, locationRenamed, EntityType.LOCATION, LOCATION_ID, 2, 'locationRenamed', { name: 'Garage – Shelf 3' }],
  [EventType.LOCATION_DELETED, locationDeleted, EntityType.LOCATION, LOCATION_ID, 3, 'locationDeleted', {}],
];
const named = golden.map((row) => [EventType[row[0]], ...row] as const);

describe('golden events', () => {
  it('cover every concrete event type exactly once', () => {
    const types = Object.values(EventType).filter((type) => typeof type === 'number' && type !== EventType.UNSPECIFIED);
    expect(golden.map(([type]) => type)).toEqual(types);
  });

  it.each(named)('%s decodes to its known fields', (_, type, bytes, entityType, entityId, sequence, payloadCase, value) => {
    const event = decodeEvent(bytes);

    expect(event).toMatchObject({ type, entityType, entityId, sequence, schemaVersion: 1, correlationId: CORRELATION_ID });
    expect(event.eventId).toBe(`00000000-0000-4000-8000-${String(golden.findIndex((row) => row[0] === type) + 1).padStart(12, '0')}`);
    expect(event.occurredAt).toMatchObject({ seconds: 1_798_632_000n, nanos: 250_000_000 });
    expect(event.payload.case).toBe(payloadCase);
    expect(event.payload.value).toMatchObject(value);
  });

  it.each(named)('%s encodes back to the same bytes', (_, _type, bytes) => {
    expect(Array.from(encodeEvent(decodeEvent(bytes)))).toEqual(Array.from(bytes));
  });

  it('keep an absent reference distinct from an id', () => {
    const event = decodeEvent(itemContainerChanged);
    expect(event.payload.case === 'itemContainerChanged' && event.payload.value.containerId).toBeUndefined();
  });
});

function created(): EventEnvelope {
  return create(EventEnvelopeSchema, {
    eventId: '6f1d3c5b-8a7e-4b2c-9d0f-1e2a3b4c5d6e',
    entityType: EntityType.ITEM,
    entityId: ITEM_ID,
    sequence: 1,
    type: EventType.ITEM_CREATED,
    schemaVersion: 1,
    occurredAt: timestampFromDate(new Date('2026-12-30T12:00:00Z')),
    correlationId: CORRELATION_ID,
    payload: { case: 'itemCreated', value: { title: 'Sandpaper P120', quantity: 0 } },
  });
}

describe('round trip', () => {
  it('preserves an event, including zero and absent fields', () => {
    const event = created();
    const decoded = decodeEvent(encodeEvent(event));

    expect(equals(EventEnvelopeSchema, decoded, event)).toBe(true);
    expect(decoded.payload.value).toMatchObject({ title: 'Sandpaper P120', quantity: 0 });
    expect(decoded.payload.case === 'itemCreated' && decoded.payload.value.description).toBeUndefined();
  });

  it('preserves envelope fields written by a newer version', () => {
    const unknownField9 = [0x4a, 0x03, 0x61, 0x62, 0x63];
    const bytes = Uint8Array.from([...encodeEvent(created()), ...unknownField9]);
    const again = Array.from(encodeEvent(decodeEvent(bytes)));
    expect(again.join()).toContain(unknownField9.join());
    expect(again).toHaveLength(bytes.length);
  });
});

describe('an inconsistent envelope', () => {
  const cases: [string, RegExp, (event: EventEnvelope) => void][] = [
    ['another event type than its payload', /Event type/, (e) => (e.type = EventType.ITEM_DELETED)],
    ['no event type', /Event type/, (e) => (e.type = EventType.UNSPECIFIED)],
    ['another entity type than its payload', /entity type/, (e) => (e.entityType = EntityType.CONTAINER)],
    ['no entity type', /entity type/, (e) => (e.entityType = EntityType.UNSPECIFIED)],
    ['no payload', /payload/, (e) => (e.payload = { case: undefined })],
    ['no schema version', /schema version/, (e) => (e.schemaVersion = 0)],
    ['an unsupported schema version', /schema version/, (e) => (e.schemaVersion = 2)],
    ['no sequence', /sequence/, (e) => (e.sequence = 0)],
    ['a creation that is not first', /sequence/, (e) => (e.sequence = 2)],
    ['no event id', /event_id/, (e) => (e.eventId = '')],
    ['an uppercase event id', /event_id/, (e) => (e.eventId = e.eventId.toUpperCase())],
    ['a UUID of another version', /entity_id/, (e) => (e.entityId = '1b4e28ba-2fa1-11d2-883f-0016d3cca427')],
    ['a UUID with trailing text', /entity_id/, (e) => (e.entityId += '\n')],
    ['a malformed correlation id', /correlation_id/, (e) => (e.correlationId = 'command-1')],
    ['no time', /occurred_at/, (e) => (e.occurredAt = undefined)],
  ];

  it.each(cases)('with %s is rejected when encoding', (_, message, change) => {
    const event = created();
    change(event);
    expect(() => encodeEvent(event)).toThrow(message);
  });

  it.each(cases)('with %s is rejected when decoding', (_, message, change) => {
    const event = created();
    change(event);
    const bytes = toBinary(EventEnvelopeSchema, event);
    expect(() => decodeEvent(bytes)).toThrow(message);
  });

  it('that is a change is rejected as the first event of an entity', () => {
    const event = clone(EventEnvelopeSchema, decodeEvent(itemTitleChanged));
    event.sequence = 1;
    expect(() => encodeEvent(event)).toThrow(/sequence/);
  });
});

describe('undecodable bytes', () => {
  it('are rejected when empty', () => {
    expect(() => decodeEvent(new Uint8Array())).toThrow(/payload/);
  });

  it('are rejected when truncated', () => {
    expect(() => decodeEvent(itemCreated.slice(0, -1))).toThrow();
  });
});

it('a fractional or negative quantity cannot be encoded', () => {
  for (const quantity of [1.5, -1]) {
    const event = created();
    if (event.payload.case === 'itemCreated') event.payload.value.quantity = quantity;
    expect(() => encodeEvent(event)).toThrow();
  }
});
