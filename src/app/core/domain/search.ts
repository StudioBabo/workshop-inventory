// One search over all three kinds (data-model.md §Search projection, FR-022–FR-024).
import type { Container, Item, Location } from './model';
import { type ResolvedLocation, resolveLocation } from './resolve-location';

export interface Inventory {
  items: readonly Item[];
  containers: readonly Container[];
  locations: readonly Location[];
}

export interface ItemHit {
  kind: 'item';
  id: string;
  title: string;
  quantity: number;
  containerName: string | null;
  resolved: ResolvedLocation<Location>;
  thumbBlobId: string | null;
}

export interface ContainerHit {
  kind: 'container';
  id: string;
  name: string;
  locationName: string | null;
  itemCount: number;
}

export interface LocationHit {
  kind: 'location';
  id: string;
  name: string;
  containerCount: number;
  /** Items whose resolved location this is, own or inherited (FR-020). */
  itemCount: number;
}

export interface SearchResults {
  items: ItemHit[];
  containers: ContainerHit[];
  locations: LocationHit[];
}

interface Entry<Hit> {
  hit: Hit;
  /** Normalized title or name first, then any other searched text. */
  keys: string[];
}

/** Everything searchable, resolved and in display order. Rebuild it when the inventory changes. */
export interface SearchIndex {
  items: Entry<ItemHit>[];
  containers: Entry<ContainerHit>[];
  locations: Entry<LocationHit>[];
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function buildSearchIndex({ items, containers, locations }: Inventory): SearchIndex {
  const containersById = byId(containers);
  const locationsById = byId(locations);
  const itemsByContainer = new Map<string | null, number>();
  const itemsByLocation = new Map<string | null, number>();
  const containersByLocation = new Map<string | null, number>();

  const itemEntries = items.map((item): Entry<ItemHit> => {
    const resolved = resolveLocation(item, containersById, locationsById);
    increment(itemsByContainer, item.containerId);
    increment(itemsByLocation, resolved.location?.id ?? null);
    return {
      hit: {
        kind: 'item',
        id: item.id,
        title: item.title,
        quantity: item.quantity,
        containerName: containersById.get(item.containerId ?? '')?.name ?? null,
        resolved,
        thumbBlobId: item.image?.thumbBlobId ?? null,
      },
      keys: [normalize(item.title), normalize(item.description ?? '')],
    };
  });
  const containerEntries = containers.map(({ id, name, locationId }): Entry<ContainerHit> => {
    increment(containersByLocation, locationId);
    return {
      hit: {
        kind: 'container',
        id,
        name,
        locationName: locationsById.get(locationId ?? '')?.name ?? null,
        itemCount: itemsByContainer.get(id) ?? 0,
      },
      keys: [normalize(name)],
    };
  });
  const locationEntries = locations.map(
    ({ id, name }): Entry<LocationHit> => ({
      hit: {
        kind: 'location',
        id,
        name,
        containerCount: containersByLocation.get(id) ?? 0,
        itemCount: itemsByLocation.get(id) ?? 0,
      },
      keys: [normalize(name)],
    }),
  );

  return {
    items: itemEntries.sort((a, b) => collator.compare(a.hit.title, b.hit.title)),
    containers: containerEntries.sort((a, b) => collator.compare(a.hit.name, b.hit.name)),
    locations: locationEntries.sort((a, b) => collator.compare(a.hit.name, b.hit.name)),
  };
}

/** Case-insensitive substring search. An empty query has no results: the lists are shown instead. */
export function search(index: SearchIndex, query: string): SearchResults {
  const needle = normalize(query.trim());
  return {
    items: match(index.items, needle),
    containers: match(index.containers, needle),
    locations: match(index.locations, needle),
  };
}

// Prefix matches first; both halves keep the order of the index.
function match<Hit>(entries: Entry<Hit>[], needle: string): Hit[] {
  if (needle === '') return [];
  const prefix: Hit[] = [];
  const other: Hit[] = [];
  for (const { hit, keys } of entries) {
    if (keys[0].startsWith(needle)) prefix.push(hit);
    else if (keys.some((key) => key.includes(needle))) other.push(hit);
  }
  return prefix.concat(other);
}

function normalize(text: string): string {
  return text.normalize('NFC').toLocaleLowerCase();
}

function byId<Row extends { id: string }>(rows: readonly Row[]): Map<string, Row> {
  return new Map(rows.map((row) => [row.id, row]));
}

function increment(counts: Map<string | null, number>, key: string | null): void {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}
