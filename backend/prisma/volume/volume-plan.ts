/**
 * Pure planning for the load-test volume dataset (T-6.2): deterministic random
 * numbers and the per-vehicle timelines the seed writes. No database access here.
 */

/** mulberry32: a small seeded generator, so every run builds the same dataset. */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** A whole number in [min, max]. */
export function randomInt(
  random: () => number,
  min: number,
  max: number,
): number {
  return min + Math.floor(random() * (max - min + 1));
}

/** "1234.56" from 123456 centavos, without floating-point rounding. */
export function formatCents(cents: number): string {
  return `${String(Math.floor(cents / 100))}.${String(cents % 100).padStart(2, '0')}`;
}

/** "12.345" from 12345 milliliters. */
export function formatMilliliters(milliliters: number): string {
  return `${String(Math.floor(milliliters / 1000))}.${String(milliliters % 1000).padStart(3, '0')}`;
}

/** "1234.5" from a reading kept in tenths of a kilometer. */
export function formatTenths(tenths: number): string {
  return `${String(Math.floor(tenths / 10))}.${String(tenths % 10)}`;
}

export interface TripPlan {
  dayIndex: number;
  /** Minutes after Manila midnight. */
  startMinute: number;
  durationMinutes: number;
  /** Tenths of a kilometer. */
  odometerIn: number;
  distance: number;
  hasIssues: boolean;
}

export interface FuelPlan {
  dayIndex: number;
  /** Tenths of a kilometer. */
  odometer: number;
  milliliters: number;
  centsPerLiter: number;
}

export interface VehicleTimeline {
  trips: TripPlan[];
  fuels: FuelPlan[];
  washDays: number[];
  /** Tenths of a kilometer at the end of the timeline. */
  finalOdometer: number;
}

export interface TimelineOptions {
  days: number;
  tripChance: number;
  /** Trip distance range in whole kilometers. */
  tripKm: readonly [number, number];
  fuelEveryKm: number;
  /** Days between fuel stops for vehicles that rarely travel. */
  fuelEveryDays: number;
  washEveryDays: number;
  issueChance: number;
  startOdometerKm: number;
}

const KM_PER_LITER = 9;
const FIRST_TRIP_MINUTE = 6 * 60;
const TRIP_START_SPREAD_MINUTES = 4 * 60;

/** One vehicle's trips, fuel stops, and washes; odometer readings only go up. */
export function planVehicleTimeline(
  random: () => number,
  options: TimelineOptions,
): VehicleTimeline {
  const trips: TripPlan[] = [];
  const fuels: FuelPlan[] = [];
  const washDays: number[] = [];
  let odometer = options.startOdometerKm * 10;
  let lastFuelOdometer = odometer;
  let lastFuelDay = 0;
  const washOffset = randomInt(random, 0, options.washEveryDays - 1);

  for (let dayIndex = 0; dayIndex < options.days; dayIndex++) {
    if (random() < options.tripChance) {
      const distance = randomInt(
        random,
        options.tripKm[0] * 10,
        options.tripKm[1] * 10,
      );
      trips.push({
        dayIndex,
        startMinute:
          FIRST_TRIP_MINUTE + randomInt(random, 0, TRIP_START_SPREAD_MINUTES),
        durationMinutes: randomInt(random, 60, 9 * 60),
        odometerIn: odometer,
        distance,
        hasIssues: random() < options.issueChance,
      });
      odometer += distance;
    }
    const kmSinceFuel = (odometer - lastFuelOdometer) / 10;
    if (
      kmSinceFuel >= options.fuelEveryKm ||
      dayIndex - lastFuelDay >= options.fuelEveryDays
    ) {
      const liters = Math.max(kmSinceFuel / KM_PER_LITER, 5);
      fuels.push({
        dayIndex,
        odometer,
        milliliters: Math.round(liters * 1000),
        centsPerLiter: randomInt(random, 5_500, 7_200),
      });
      lastFuelOdometer = odometer;
      lastFuelDay = dayIndex;
    }
    if ((dayIndex + washOffset) % options.washEveryDays === 0)
      washDays.push(dayIndex);
  }
  return { trips, fuels, washDays, finalOdometer: odometer };
}

/** Actual fuel cost in centavos, rounded to the centavo. */
export function fuelCents({ milliliters, centsPerLiter }: FuelPlan): number {
  return Math.round((milliliters * centsPerLiter) / 1000);
}

/** The PO amount: the actual cost rounded up to the next ₱100. */
export function purchaseOrderCents(actualCents: number): number {
  return Math.ceil(actualCents / 10_000) * 10_000;
}

export interface StockIssue {
  dayIndex: number;
  quantity: number;
  key: string;
}

export interface LedgerEntry {
  dayIndex: number;
  type: 'RECEIVED' | 'ISSUED';
  quantityChange: number;
  stockAfter: number;
  /** The issue this row records; absent on receipts. */
  key?: string;
}

/**
 * A part's ledger: a receipt every `receiveEveryDays`, the issues in date order,
 * and a top-up receipt before any issue the stock can't cover (stock never goes negative).
 */
export function planStockLedger(
  issues: readonly StockIssue[],
  options: { days: number; receiveEveryDays: number; receiveQuantity: number },
): LedgerEntry[] {
  const sorted = [...issues].sort((a, b) => a.dayIndex - b.dayIndex);
  const ledger: LedgerEntry[] = [];
  let stock = 0;
  let next = 0;
  const receive = (dayIndex: number, quantity: number): void => {
    stock += quantity;
    ledger.push({
      dayIndex,
      type: 'RECEIVED',
      quantityChange: quantity,
      stockAfter: stock,
    });
  };

  for (let dayIndex = 0; dayIndex < options.days; dayIndex++) {
    if (dayIndex % options.receiveEveryDays === 0)
      receive(dayIndex, options.receiveQuantity);
    while (next < sorted.length && sorted[next].dayIndex === dayIndex) {
      const issue = sorted[next++];
      if (stock < issue.quantity)
        receive(dayIndex, issue.quantity - stock + options.receiveQuantity);
      stock -= issue.quantity;
      ledger.push({
        dayIndex,
        type: 'ISSUED',
        quantityChange: -issue.quantity,
        stockAfter: stock,
        key: issue.key,
      });
    }
  }
  return ledger;
}

/**
 * Sequence numbers per year in date order, continuing after the counter's last value,
 * so load-test job orders never collide with numbers already in the database.
 */
export function assignJobOrderNumbers<
  T extends { year: number; dayIndex: number },
>(
  jobOrders: readonly T[],
  lastValueByYear: ReadonlyMap<number, number>,
): Array<T & { numberSeq: number; number: string }> {
  const next = new Map(lastValueByYear);
  return [...jobOrders]
    .sort((a, b) => a.dayIndex - b.dayIndex)
    .map((jobOrder) => {
      const numberSeq = (next.get(jobOrder.year) ?? 0) + 1;
      next.set(jobOrder.year, numberSeq);
      const number = `JO-${String(jobOrder.year)}-${String(numberSeq).padStart(4, '0')}`;
      return { ...jobOrder, numberSeq, number };
    });
}
