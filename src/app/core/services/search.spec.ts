import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Container, Item, Location } from '../domain/model';
import { InventoryProjections, SearchService } from './search';

const row = { version: 1, createdAt: 0, updatedAt: 0 };
const drill: Item = {
  ...row,
  id: 'drill',
  title: 'Cordless drill',
  description: null,
  quantity: 2,
  containerId: 'case',
  locationId: null,
  image: null,
  blobIds: [],
};
const toolCase: Container = { ...row, id: 'case', name: 'Tool case', locationId: 'garage' };
const garage: Location = { ...row, id: 'garage', name: 'Garage' };
const loft: Location = { ...row, id: 'loft', name: 'Loft' };

function setup(term = 'drill') {
  const projections = {
    items: signal<readonly Item[]>([drill]),
    containers: signal<readonly Container[]>([toolCase]),
    locations: signal<readonly Location[]>([garage, loft]),
  };
  TestBed.configureTestingModule({ providers: [{ provide: InventoryProjections, useValue: projections }] });
  const query = signal(term);
  return { ...projections, query, results: TestBed.inject(SearchService).results(query) };
}

describe('SearchService', () => {
  it('finds all three kinds in the committed projections', () => {
    const { query, results } = setup();
    expect(results().items).toMatchObject([{ id: 'drill', quantity: 2, containerName: 'Tool case' }]);
    query.set('case');
    expect(results().containers).toMatchObject([{ id: 'case', locationName: 'Garage', itemCount: 1 }]);
    query.set('garage');
    expect(results().locations).toMatchObject([{ id: 'garage', containerCount: 1, itemCount: 1 }]);
  });

  it('follows a changed quantity', () => {
    const { items, results } = setup();
    expect(results().items[0].quantity).toBe(2);
    items.set([{ ...drill, quantity: 1 }]);
    expect(results().items[0].quantity).toBe(1);
  });

  it('follows changed text', () => {
    const { items, query, results } = setup();
    expect(results().items).toHaveLength(1);
    items.set([{ ...drill, title: 'Impact driver', description: 'red' }]);
    expect(results().items).toEqual([]);
    query.set('RED');
    expect(results().items).toMatchObject([{ title: 'Impact driver' }]);
  });

  it('drops a deleted item', () => {
    const { items, results } = setup();
    expect(results().items).toHaveLength(1);
    items.set([]);
    expect(results().items).toEqual([]);
  });

  it('follows a moved container', () => {
    const { containers, results } = setup();
    expect(results().items[0].resolved).toEqual({ location: garage, source: 'container' });
    containers.set([{ ...toolCase, locationId: 'loft' }]);
    expect(results().items[0].resolved).toEqual({ location: loft, source: 'container' });
  });
});
