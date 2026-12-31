import { MAX_QUANTITY, parseQuantity, restock, setQuantity, use } from './quantity';

const INVALID = 'Enter a whole number from 0 to 999,999';
const INVALID_AMOUNT = 'Enter a whole number from 1 to 999,999';

describe('parseQuantity', () => {
  it.each([
    ['0', 0],
    ['1', 1],
    ['  50\t', 50],
    ['007', 7],
    ['999999', MAX_QUANTITY],
  ])('accepts %j', (input, value) => {
    expect(parseQuantity(input)).toEqual({ ok: true, value });
  });

  it.each([
    ['blank', ''],
    ['whitespace only', '   '],
    ['an internal space', '1 000'],
    ['a minus sign', '-1'],
    ['a plus sign', '+1'],
    ['a decimal point', '2.5'],
    ['a decimal comma', '2,5'],
    ['a whole decimal', '2.0'],
    ['an exponent', '1e3'],
    ['a hexadecimal number', '0x10'],
    ['letters', 'abc'],
    ['trailing letters', '12a'],
    ['a second line', '1\n2'],
    ['non-ASCII digits', '\u0661\u0662'],
    ['one above the maximum', '1000000'],
    ['more digits than a number holds', '9'.repeat(400)],
  ])('rejects %s', (_, input) => {
    expect(parseQuantity(input)).toEqual({ ok: false, message: INVALID });
  });
});

describe('use', () => {
  it('subtracts the amount', () => {
    expect(use(50, 12)).toEqual({ ok: true, quantity: 38, delta: -12 });
  });

  it('reaches exactly zero', () => {
    expect(use(3, 3)).toEqual({ ok: true, quantity: 0, delta: -3 });
  });

  it.each([1, 5])('reports out of stock when using %i of 0', (amount) => {
    expect(use(0, amount)).toEqual({ ok: false, quantity: 0, message: 'Out of stock' });
  });

  it('keeps the quantity when more is used than is in stock', () => {
    expect(use(3, 4)).toEqual({ ok: false, quantity: 3, message: 'Only 3 in stock' });
  });

  it('formats a large stock in the message', () => {
    expect(use(1234, 5000)).toMatchObject({ message: 'Only 1,234 in stock' });
  });
});

describe('restock', () => {
  it('adds the amount', () => {
    expect(restock(38, 12)).toEqual({ ok: true, quantity: 50, delta: 12 });
  });

  it('reaches exactly the maximum', () => {
    expect(restock(MAX_QUANTITY - 1, 1)).toEqual({ ok: true, quantity: MAX_QUANTITY, delta: 1 });
  });

  it.each([
    [MAX_QUANTITY, 1],
    [MAX_QUANTITY - 1, 2],
  ])('keeps %i when restocking %i would exceed the maximum', (quantity, amount) => {
    expect(restock(quantity, amount)).toEqual({ ok: false, quantity, message: 'Maximum quantity reached' });
  });
});

describe.each([
  ['use', use],
  ['restock', restock],
])('%s amount', (_, operation) => {
  it.each([0, -1, 1.5, NaN, Infinity, MAX_QUANTITY + 1])('rejects %d', (amount) => {
    expect(operation(10, amount)).toEqual({ ok: false, quantity: 10, message: INVALID_AMOUNT });
  });
});

describe('setQuantity', () => {
  it.each([0, 7, MAX_QUANTITY])('sets exactly %i', (value) => {
    expect(setQuantity(5, value)).toEqual({ ok: true, quantity: value, delta: value - 5 });
  });

  it('reports a zero delta when nothing changes', () => {
    expect(setQuantity(5, 5)).toEqual({ ok: true, quantity: 5, delta: 0 });
  });

  it.each([-1, 2.5, NaN, Infinity, MAX_QUANTITY + 1])('rejects %d and keeps the quantity', (value) => {
    expect(setQuantity(5, value)).toEqual({ ok: false, quantity: 5, message: INVALID });
  });
});

describe('random operations', () => {
  // mulberry32: a fixed seed keeps a failure reproducible.
  function random(seed: number): () => number {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  it('never leave the whole numbers from 0 to the maximum', () => {
    const next = random(20261230);
    const amounts = [0, 1, 2, 10, 0.5, -3, 499_999, MAX_QUANTITY, MAX_QUANTITY + 1];
    const operations = [use, restock, setQuantity];
    let quantity = 1;
    let accepted = 0;
    let rejected = 0;

    for (let i = 0; i < 20_000; i++) {
      const amount = next() < 0.5 ? amounts[Math.floor(next() * amounts.length)] : Math.floor(next() * 2000);
      const result = operations[Math.floor(next() * operations.length)](quantity, amount);

      if (result.ok) {
        accepted++;
        expect(result.quantity).toBe(quantity + result.delta);
      } else {
        rejected++;
        expect(result.quantity).toBe(quantity);
        expect(result.message).not.toBe('');
      }
      quantity = result.quantity;
      expect(Number.isInteger(quantity) && quantity >= 0 && quantity <= MAX_QUANTITY).toBe(true);
    }
    expect(accepted).toBeGreaterThan(1000);
    expect(rejected).toBeGreaterThan(1000);
  });
});
