// Quantity rules (data-model.md §Value object: Quantity, FR-004).
export const MAX_QUANTITY = 999_999;

export type ParsedQuantity = { ok: true; value: number } | { ok: false; message: string };

/** `quantity` is the value to keep: the new one when accepted, the unchanged one when rejected. */
export type QuantityChange =
  | { ok: true; quantity: number; delta: number }
  | { ok: false; quantity: number; message: string };

const INVALID_QUANTITY = `Enter a whole number from 0 to ${format(MAX_QUANTITY)}`;
const INVALID_AMOUNT = `Enter a whole number from 1 to ${format(MAX_QUANTITY)}`;

/** Parses manual entry: digits only, surrounding whitespace ignored. */
export function parseQuantity(input: string): ParsedQuantity {
  const digits = input.trim();
  const value = Number(digits);
  return /^\d+$/.test(digits) && isQuantity(value)
    ? { ok: true, value }
    : { ok: false, message: INVALID_QUANTITY };
}

export function use(quantity: number, amount: number): QuantityChange {
  if (!isAmount(amount)) return { ok: false, quantity, message: INVALID_AMOUNT };
  if (quantity === 0) return { ok: false, quantity, message: 'Out of stock' };
  if (amount > quantity) return { ok: false, quantity, message: `Only ${format(quantity)} in stock` };
  return { ok: true, quantity: quantity - amount, delta: -amount };
}

export function restock(quantity: number, amount: number): QuantityChange {
  if (!isAmount(amount)) return { ok: false, quantity, message: INVALID_AMOUNT };
  if (quantity + amount > MAX_QUANTITY) return { ok: false, quantity, message: 'Maximum quantity reached' };
  return { ok: true, quantity: quantity + amount, delta: amount };
}

/** A zero `delta` means the value is unchanged: the caller emits no event. */
export function setQuantity(quantity: number, value: number): QuantityChange {
  if (!isQuantity(value)) return { ok: false, quantity, message: INVALID_QUANTITY };
  return { ok: true, quantity: value, delta: value - quantity };
}

function isQuantity(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= MAX_QUANTITY;
}

function isAmount(value: number): boolean {
  return isQuantity(value) && value > 0;
}

function format(value: number): string {
  return value.toLocaleString('en-US');
}
