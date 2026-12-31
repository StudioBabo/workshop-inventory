/** Where something is, and whether that is its own location or inherited from its container. */
export type ResolvedLocation<L> =
  | { location: L; source: 'own' | 'container' }
  | { location: null; source: 'none' };

/**
 * The only implementation of the location rule (P-4, FR-016): own location, else the
 * container's, else unknown. An id without a row counts as not set.
 */
export function resolveLocation<L>(
  item: { containerId: string | null; locationId: string | null },
  containersById: ReadonlyMap<string, { locationId: string | null }>,
  locationsById: ReadonlyMap<string, L>,
): ResolvedLocation<L> {
  const own = find(locationsById, item.locationId);
  if (own) return { location: own, source: 'own' };

  const inherited = find(locationsById, find(containersById, item.containerId)?.locationId ?? null);
  if (inherited) return { location: inherited, source: 'container' };

  return { location: null, source: 'none' };
}

function find<T>(rows: ReadonlyMap<string, T>, id: string | null): T | undefined {
  return id === null ? undefined : rows.get(id);
}
