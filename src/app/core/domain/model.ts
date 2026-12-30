// Projected rows (data-model.md §Projections). Times are epoch milliseconds.

export interface ItemImage {
  fullBlobId: string;
  thumbBlobId: string;
  mediaType: string;
  width: number;
  height: number;
}

export interface Item {
  id: string;
  version: number;
  title: string;
  description: string | null;
  quantity: number;
  containerId: string | null;
  /** The item's own location; use resolveLocation() for its whereabouts. */
  locationId: string | null;
  image: ItemImage | null;
  blobIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface Container {
  id: string;
  version: number;
  name: string;
  locationId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface Location {
  id: string;
  version: number;
  name: string;
  createdAt: number;
  updatedAt: number;
}
