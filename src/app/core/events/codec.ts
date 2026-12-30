import { fromBinary, toBinary } from '@bufbuild/protobuf';
import {
  EntityType,
  type EventEnvelope,
  EventEnvelopeSchema,
  EventType,
} from './gen/workshop/inventory/events/v1/events_pb';

const SCHEMA_VERSION = 1;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

type PayloadCase = NonNullable<EventEnvelope['payload']['case']>;

// The event and entity type each payload belongs to (E-2). A new payload does not compile without one.
const PAYLOADS: Record<PayloadCase, readonly [EventType, EntityType]> = {
  itemCreated: [EventType.ITEM_CREATED, EntityType.ITEM],
  itemTitleChanged: [EventType.ITEM_TITLE_CHANGED, EntityType.ITEM],
  itemDescriptionChanged: [EventType.ITEM_DESCRIPTION_CHANGED, EntityType.ITEM],
  itemQuantityAdjusted: [EventType.ITEM_QUANTITY_ADJUSTED, EntityType.ITEM],
  itemQuantitySet: [EventType.ITEM_QUANTITY_SET, EntityType.ITEM],
  itemContainerChanged: [EventType.ITEM_CONTAINER_CHANGED, EntityType.ITEM],
  itemLocationChanged: [EventType.ITEM_LOCATION_CHANGED, EntityType.ITEM],
  itemImageSet: [EventType.ITEM_IMAGE_SET, EntityType.ITEM],
  itemImageRemoved: [EventType.ITEM_IMAGE_REMOVED, EntityType.ITEM],
  itemDeleted: [EventType.ITEM_DELETED, EntityType.ITEM],
  containerCreated: [EventType.CONTAINER_CREATED, EntityType.CONTAINER],
  containerRenamed: [EventType.CONTAINER_RENAMED, EntityType.CONTAINER],
  containerLocationChanged: [EventType.CONTAINER_LOCATION_CHANGED, EntityType.CONTAINER],
  containerDeleted: [EventType.CONTAINER_DELETED, EntityType.CONTAINER],
  locationCreated: [EventType.LOCATION_CREATED, EntityType.LOCATION],
  locationRenamed: [EventType.LOCATION_RENAMED, EntityType.LOCATION],
  locationDeleted: [EventType.LOCATION_DELETED, EntityType.LOCATION],
};
const CREATIONS: readonly EventType[] = [
  EventType.ITEM_CREATED,
  EventType.CONTAINER_CREATED,
  EventType.LOCATION_CREATED,
];

/** The canonical stored form of an event (E-5). Throws when the envelope is inconsistent. */
export function encodeEvent(event: EventEnvelope): Uint8Array {
  assertConsistent(event);
  return toBinary(EventEnvelopeSchema, event);
}

/** Reads a stored event. Throws when the bytes are malformed or the envelope is inconsistent. */
export function decodeEvent(bytes: Uint8Array): EventEnvelope {
  const event = fromBinary(EventEnvelopeSchema, bytes);
  assertConsistent(event);
  return event;
}

/** What one envelope can prove about itself; order within a stream is the event store's concern. */
function assertConsistent(event: EventEnvelope): void {
  const { payload, type, entityType, sequence, schemaVersion } = event;
  if (payload.case === undefined) throw new Error('Event has no known payload');

  const [expectedType, expectedEntityType] = PAYLOADS[payload.case];
  if (type !== expectedType) throw new Error(`Event type ${type} does not match payload ${payload.case}`);
  if (entityType !== expectedEntityType) {
    throw new Error(`Event entity type ${entityType} does not match payload ${payload.case}`);
  }
  if (schemaVersion !== SCHEMA_VERSION) throw new Error(`Unsupported event schema version ${schemaVersion}`);
  if (sequence < 1 || (sequence === 1) !== CREATIONS.includes(type)) {
    throw new Error(`Event sequence ${sequence} is not valid for payload ${payload.case}`);
  }
  assertUuid('event_id', event.eventId);
  assertUuid('entity_id', event.entityId);
  assertUuid('correlation_id', event.correlationId);
  if (!event.occurredAt) throw new Error('Event has no occurred_at');
}

function assertUuid(field: string, value: string): void {
  if (!UUID_V4.test(value)) throw new Error(`Event ${field} is not a lowercase UUID v4: "${value}"`);
}
