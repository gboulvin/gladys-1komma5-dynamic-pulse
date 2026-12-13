import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, cheapestWindow, currentSlot, parseSlots, slotMinutes } from '../src/prices.js';

// 8 quarter-hours from 10:00Z: 0.30, 0.30, 0.10, 0.10, 0.20, 0.20, 0.40, 0.40
const PRICES = [0.3, 0.3, 0.1, 0.1, 0.2, 0.2, 0.4, 0.4];
const timeseries = Object.fromEntries(
  PRICES.map((price, i) => {
    const minutes = i * 15;
    const key = `2026-03-10T${String(10 + Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}Z`;
    return [
      key,
      { marketPrice: String(price - 0.1), marketPriceWithGridCostAndVat: String(price) },
    ];
  }),
);
const slots = parseSlots(timeseries);

test('parseSlots sorts the slots and prefers the all-in price', () => {
  assert.equal(slots.length, 8);
  assert.equal(slots[0].price, 0.3);
  assert.ok(Math.abs(slots[0].spot - 0.2) < 1e-9);
  assert.equal(slotMinutes(slots), 15);
});

test('parseSlots falls back to the spot price and skips broken rows', () => {
  const parsed = parseSlots({
    '2026-03-10T10:00Z': { marketPrice: '0.5' },
    'not a date': { marketPrice: '1' },
    '2026-03-10T11:00Z': { marketPrice: 'x' },
  });
  assert.deepEqual(
    parsed.map((s) => s.price),
    [0.5],
  );
  assert.deepEqual(parseSlots(undefined), []);
});

test('currentSlot finds the slot containing the instant', () => {
  assert.equal(currentSlot(slots, new Date('2026-03-10T10:20:00Z')).price, 0.3);
  assert.equal(currentSlot(slots, new Date('2026-03-10T10:30:00Z')).price, 0.1);
  assert.equal(currentSlot(slots, new Date('2026-03-10T13:00:00Z')), null);
});

test('cheapestWindow picks the cheapest consecutive run that has not ended', () => {
  const window = cheapestWindow(slots, new Date('2026-03-10T10:00:00Z'), 30);
  assert.equal(window.start.toISOString(), '2026-03-10T10:30:00.000Z');
  assert.equal(window.end.toISOString(), '2026-03-10T11:00:00.000Z');
  assert.ok(Math.abs(window.average - 0.1) < 1e-9);
  // Once the cheap run is over, the next best one is chosen.
  const later = cheapestWindow(slots, new Date('2026-03-10T11:05:00Z'), 30);
  assert.equal(later.start.toISOString(), '2026-03-10T11:00:00.000Z');
});

test('cheapestWindow refuses a window with a hole, and an impossible length', () => {
  const holed = parseSlots({
    '2026-03-10T10:00Z': { marketPrice: '0.1' },
    '2026-03-10T10:15Z': { marketPrice: '0.1' },
    '2026-03-10T10:45Z': { marketPrice: '0.1' },
  });
  assert.equal(cheapestWindow(holed, new Date('2026-03-10T10:00:00Z'), 45), null);
  assert.equal(cheapestWindow(slots, new Date('2026-03-10T10:00:00Z'), 480), null);
});

test('analyze reports the flags of the current slot', () => {
  const cheap = analyze(slots, new Date('2026-03-10T10:40:00Z'), 30);
  assert.equal(cheap.price, 0.1);
  assert.equal(cheap.belowAverage, true);
  assert.equal(cheap.cheapestNow, true);
  assert.equal(cheap.negative, false);
  const dear = analyze(slots, new Date('2026-03-10T11:45:00Z'), 30);
  assert.equal(dear.belowAverage, false);
  assert.equal(dear.cheapestNow, false);
  assert.equal(analyze(slots, new Date('2026-03-11T10:00:00Z'), 30), null);
});

test('analyze flags a negative spot price', () => {
  const negative = parseSlots({ '2026-03-10T10:00Z': { marketPrice: '-0.01' } });
  assert.equal(analyze(negative, new Date('2026-03-10T10:05:00Z'), 60).negative, true);
});
