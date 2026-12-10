import { describe, expect, it } from 'vitest';
import {
  assignJobOrderNumbers,
  createRandom,
  formatCents,
  formatMilliliters,
  formatTenths,
  planStockLedger,
  planVehicleTimeline,
  purchaseOrderCents,
} from './volume-plan.js';

const TIMELINE = {
  days: 365,
  tripChance: 0.8,
  tripKm: [5, 120],
  fuelEveryKm: 350,
  fuelEveryDays: 10,
  washEveryDays: 14,
  issueChance: 0.03,
  startOdometerKm: 10_000,
} as const;

describe('createRandom', () => {
  it('repeats the same sequence for the same seed', () => {
    const a = createRandom(57);
    const b = createRandom(57);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});

describe('number formatting', () => {
  it.each([
    [formatCents(123_405), '1234.05'],
    [formatCents(7), '0.07'],
    [formatMilliliters(12_005), '12.005'],
    [formatTenths(105), '10.5'],
  ])('formats %s as %s', (actual, expected) => {
    expect(actual).toBe(expected);
  });

  it('rounds the PO amount up to the next 100 pesos', () => {
    expect(purchaseOrderCents(250_001)).toBe(260_000);
  });
});

describe('planVehicleTimeline', () => {
  const timeline = planVehicleTimeline(createRandom(1), TIMELINE);

  it('chains trips so each odometer in is the previous trip end', () => {
    const gaps = timeline.trips
      .slice(1)
      .filter(
        (trip, i) =>
          trip.odometerIn !==
          timeline.trips[i].odometerIn + timeline.trips[i].distance,
      );
    expect(gaps).toEqual([]);
  });

  it('records fuel odometer readings that never go down', () => {
    const drops = timeline.fuels
      .slice(1)
      .filter((fuel, i) => fuel.odometer < timeline.fuels[i].odometer);
    expect(timeline.fuels.length).toBeGreaterThan(20);
    expect(drops).toEqual([]);
  });

  it('washes every 14 days', () => {
    expect(timeline.washDays[1] - timeline.washDays[0]).toBe(14);
  });
});

describe('planStockLedger', () => {
  const ledger = planStockLedger(
    [
      { dayIndex: 5, quantity: 4, key: 'a' },
      { dayIndex: 2, quantity: 25, key: 'b' },
    ],
    { days: 10, receiveEveryDays: 30, receiveQuantity: 10 },
  );

  it('tops up stock before an issue it cannot cover and never goes negative', () => {
    expect(
      ledger.map((entry) => [
        entry.type,
        entry.quantityChange,
        entry.stockAfter,
      ]),
    ).toEqual([
      ['RECEIVED', 10, 10],
      ['RECEIVED', 25, 35],
      ['ISSUED', -25, 10],
      ['ISSUED', -4, 6],
    ]);
  });
});

describe('assignJobOrderNumbers', () => {
  it('numbers by date within each year, after existing numbers', () => {
    const numbered = assignJobOrderNumbers(
      [
        { year: 2026, dayIndex: 9 },
        { year: 2025, dayIndex: 1 },
        { year: 2026, dayIndex: 3 },
      ],
      new Map([[2026, 12]]),
    );
    expect(numbered.map((jobOrder) => jobOrder.number)).toEqual([
      'JO-2025-0001',
      'JO-2026-0013',
      'JO-2026-0014',
    ]);
  });
});
