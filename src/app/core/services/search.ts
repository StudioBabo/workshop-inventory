import { computed, inject, Injectable, type Signal } from '@angular/core';
import type { Container, Item, Location } from '../domain/model';
import { buildSearchIndex, search, type SearchResults } from '../domain/search';

/** The committed projections, as live signals. The inventory service provides them (T014). */
export abstract class InventoryProjections {
  abstract readonly items: Signal<readonly Item[]>;
  abstract readonly containers: Signal<readonly Container[]>;
  abstract readonly locations: Signal<readonly Location[]>;
}

@Injectable({ providedIn: 'root' })
export class SearchService {
  private readonly projections = inject(InventoryProjections);

  // Rebuilt when the inventory changes, not on every keystroke.
  private readonly index = computed(() =>
    buildSearchIndex({
      items: this.projections.items(),
      containers: this.projections.containers(),
      locations: this.projections.locations(),
    }),
  );

  /** Live results for `query`; the view debounces its input. */
  results(query: () => string): Signal<SearchResults> {
    return computed(() => search(this.index(), query()));
  }
}
