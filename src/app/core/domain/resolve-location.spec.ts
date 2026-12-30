import { resolveLocation } from './resolve-location';

const garage = { id: 'garage', name: 'Garage' };
const workbench = { id: 'workbench', name: 'Workbench' };
const basement = { id: 'basement', name: 'Basement' };
const locations = byId([garage, workbench, basement]);
const containers = byId([
  { id: 'box-a', locationId: 'garage' },
  { id: 'box-b', locationId: null },
  { id: 'box-c', locationId: 'deleted-location' },
]);
const UNKNOWN = { location: null, source: 'none' };

function byId<T extends { id: string }>(rows: T[]): Map<string, T> {
  return new Map(rows.map((row) => [row.id, row]));
}

describe('resolveLocation', () => {
  it('uses the own location of an item without a container', () => {
    const item = { containerId: null, locationId: 'workbench' };
    expect(resolveLocation(item, containers, locations)).toEqual({ location: workbench, source: 'own' });
  });

  it('prefers the own location over the location of the container', () => {
    const item = { containerId: 'box-a', locationId: 'workbench' };
    expect(resolveLocation(item, containers, locations)).toEqual({ location: workbench, source: 'own' });
  });

  it('reports an own location as own even when the container is in the same place', () => {
    const item = { containerId: 'box-a', locationId: 'garage' };
    expect(resolveLocation(item, containers, locations)).toEqual({ location: garage, source: 'own' });
  });

  it('inherits the location of the container', () => {
    const item = { containerId: 'box-a', locationId: null };
    expect(resolveLocation(item, containers, locations)).toEqual({ location: garage, source: 'container' });
  });

  it.each([
    ['has neither container nor location', { containerId: null, locationId: null }],
    ['is in a container without a location', { containerId: 'box-b', locationId: null }],
    ['is in a container whose location is missing', { containerId: 'box-c', locationId: null }],
    ['refers to a missing container', { containerId: 'deleted-box', locationId: null }],
    ['refers to a missing location', { containerId: null, locationId: 'deleted-location' }],
  ])('is unknown when the item %s', (_, item) => {
    expect(resolveLocation(item, containers, locations)).toEqual(UNKNOWN);
  });

  it('falls back to the container when the own location is missing', () => {
    const item = { containerId: 'box-a', locationId: 'deleted-location' };
    expect(resolveLocation(item, containers, locations)).toEqual({ location: garage, source: 'container' });
  });

  it('follows a moved container immediately, except for items with an own location', () => {
    const moved = byId([{ id: 'box-a', locationId: 'basement' }]);
    const inheriting = { containerId: 'box-a', locationId: null };
    const own = { containerId: 'box-a', locationId: 'workbench' };
    expect(resolveLocation(inheriting, moved, locations)).toEqual({ location: basement, source: 'container' });
    expect(resolveLocation(own, moved, locations)).toEqual({ location: workbench, source: 'own' });
  });
});
