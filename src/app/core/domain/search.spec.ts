import type { Container, Item, Location } from './model';
import { buildSearchIndex, type Inventory, search as searchIndex, type SearchResults } from './search';

const row = { version: 1, createdAt: 0, updatedAt: 0 };
const item = (id: string, title: string, rest: Partial<Item> = {}): Item => ({
  ...row,
  id,
  title,
  description: null,
  quantity: 1,
  containerId: null,
  locationId: null,
  image: null,
  blobIds: [],
  ...rest,
});
const container = (id: string, name: string, locationId: string | null = null): Container => ({ ...row, id, name, locationId });
const location = (id: string, name: string): Location => ({ ...row, id, name });

// quickstart.md §4 US3, plus an item that matches "screw".
const garage = location('garage', 'Garage');
const inventory: Inventory = {
  items: [
    item('drill', 'Cordless drill', { quantity: 2, containerId: 'tool-case' }),
    item('sandpaper', 'Sandpaper P120'),
    item('disc', 'Cutting disc', { description: 'fits Bosch grinder' }),
    item('screws', 'M4 x 20 screws', { quantity: 50, containerId: 'screw-box' }),
  ],
  containers: [container('tool-case', 'Tool case', 'garage'), container('screw-box', 'Screw box')],
  locations: [garage, location('screw-shelf', 'Screw shelf')],
};
const empty: Inventory = { items: [], containers: [], locations: [] };

const search = (query: string, data: Partial<Inventory> = inventory) =>
  searchIndex(buildSearchIndex({ ...empty, ...data }), query);
const ids = (results: SearchResults) => ({
  items: results.items.map(({ id }) => id),
  containers: results.containers.map(({ id }) => id),
  locations: results.locations.map(({ id }) => id),
});
const none = { items: [], containers: [], locations: [] };
const itemIds = (query: string, items: Item[]) => ids(search(query, { items })).items;

describe('search matching', () => {
  it('groups matches of all three kinds', () => {
    const results = search('screw');
    expect(ids(results)).toEqual({ items: ['screws'], containers: ['screw-box'], locations: ['screw-shelf'] });
    expect([results.items[0].kind, results.containers[0].kind, results.locations[0].kind]).toEqual([
      'item',
      'container',
      'location',
    ]);
  });

  it.each(['sandpaper p120', 'SANDPAPER', 'paper', 'dPaP', 'r p1'])('finds part of a title in any case: %s', (query) => {
    expect(ids(search(query)).items).toEqual(['sandpaper']);
  });

  it('finds an item by its description only', () => {
    expect(ids(search('bosch'))).toEqual({ ...none, items: ['disc'] });
  });

  it('ignores surrounding whitespace but not inner whitespace', () => {
    expect(ids(search('  drill ')).items).toEqual(['drill']);
    expect(ids(search('cordless  drill')).items).toEqual([]);
  });

  it('matches composed and decomposed characters', () => {
    const composed = 'D\u00fcbel';
    const decomposed = 'Du\u0308bel';
    expect(itemIds(decomposed, [item('a', composed)])).toEqual(['a']);
    expect(itemIds(composed.toUpperCase(), [item('a', decomposed)])).toEqual(['a']);
  });

  it('does not match across title and description', () => {
    expect(itemIds('drill bosch', [item('a', 'drill', { description: 'bosch' })])).toEqual([]);
  });

  it('treats special characters literally', () => {
    expect(itemIds('.*', [item('a', 'M4'), item('b', 'pattern .* here')])).toEqual(['b']);
  });

  it('does not match an item by the name of its container or location', () => {
    expect(ids(search('tool case')).items).toEqual([]);
    expect(ids(search('garage')).items).toEqual([]);
  });

  it.each(['', '   '])('returns no groups for the empty query %j', (query) => {
    expect(search(query)).toEqual(none);
  });

  it('returns empty groups when nothing matches', () => {
    expect(search('xyzzy')).toEqual(none);
  });
});

describe('search context', () => {
  it('shows quantity, container, resolved location and thumbnail of an item', () => {
    const image = { fullBlobId: 'full', thumbBlobId: 'thumb', mediaType: 'image/jpeg', width: 1, height: 1 };
    const items = [{ ...inventory.items[0], image }];
    expect(search('drill', { ...inventory, items }).items).toEqual([
      {
        kind: 'item',
        id: 'drill',
        title: 'Cordless drill',
        quantity: 2,
        containerName: 'Tool case',
        resolved: { location: garage, source: 'container' },
        thumbBlobId: 'thumb',
      },
    ]);
  });

  it('shows an own location as own', () => {
    const items = [item('a', 'drill', { containerId: 'screw-box', locationId: 'garage' })];
    expect(search('drill', { ...inventory, items }).items[0]).toMatchObject({
      containerName: 'Screw box',
      resolved: { location: garage, source: 'own' },
    });
  });

  it('shows missing whereabouts as unknown', () => {
    expect(search('sandpaper').items[0]).toMatchObject({
      containerName: null,
      resolved: { location: null, source: 'none' },
      thumbBlobId: null,
    });
  });

  it('tells containers with the same name apart by location and content', () => {
    const data = {
      items: [item('a', 'x', { containerId: 'one' }), item('b', 'y', { containerId: 'one' })],
      containers: [container('one', 'Box', 'garage'), container('two', 'Box')],
      locations: [garage],
    };
    expect(search('box', data).containers).toEqual([
      { kind: 'container', id: 'one', name: 'Box', locationName: 'Garage', itemCount: 2 },
      { kind: 'container', id: 'two', name: 'Box', locationName: null, itemCount: 0 },
    ]);
  });

  it('counts the containers and the own and inherited items of a location', () => {
    const data = {
      items: [
        item('inherited', 'a', { containerId: 'box' }),
        item('own', 'b', { locationId: 'garage' }),
        item('elsewhere', 'c', { containerId: 'box', locationId: 'loft' }),
      ],
      containers: [container('box', 'Box', 'garage')],
      locations: [garage, location('loft', 'Loft')],
    };
    expect(search('garage', data).locations).toEqual([
      { kind: 'location', id: 'garage', name: 'Garage', containerCount: 1, itemCount: 2 },
    ]);
  });
});

describe('search order', () => {
  it('puts prefix matches first, then sorts naturally without regard to case', () => {
    const items = [
      item('a', 'Wood screw'),
      item('b', 'screw M10'),
      item('c', 'Brass screw'),
      item('d', 'Screw M4'),
      item('e', 'SCREW anchor'),
    ];
    expect(itemIds('screw', items)).toEqual(['e', 'd', 'b', 'c', 'a']);
  });

  it('ranks a match in the description only after titles that start with the query', () => {
    const items = [item('a', 'Adapter', { description: 'drill chuck' }), item('b', 'Drill')];
    expect(itemIds('drill', items)).toEqual(['b', 'a']);
  });

  it('applies to containers and locations too', () => {
    const results = search('box', {
      containers: [container('a', 'A box'), container('b', 'Box 10'), container('c', 'Box 9')],
      locations: [location('a', 'A box'), location('b', 'Box 10'), location('c', 'Box 9')],
    });
    expect(ids(results)).toEqual({ items: [], containers: ['c', 'b', 'a'], locations: ['c', 'b', 'a'] });
  });
});

it('searches 5,000 items well within a second', () => {
  const items = Array.from({ length: 5000 }, (_, i) =>
    item(`${i}`, `Screw M${i % 20} x ${i}`, { description: `Drawer ${i}`, containerId: 'tool-case' }),
  );
  const index = buildSearchIndex({ ...inventory, items });
  const start = performance.now();
  expect(searchIndex(index, 'screw').items).toHaveLength(5000);
  expect(performance.now() - start).toBeLessThan(1000);
});
