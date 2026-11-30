import { Prisma } from '#src/generated/prisma/client.js';

export interface Fill {
  odometer: Prisma.Decimal | null;
  liters: Prisma.Decimal;
  actualAmount: Prisma.Decimal;
}

export interface FuelSummary {
  entries: number;
  liters: string;
  spend: string;
  /** km; null with fewer than two readings (BR-15). */
  distance: string | null;
  kmPerLiter: string | null;
}

const ZERO = new Prisma.Decimal(0);

function sum(values: Prisma.Decimal[]): Prisma.Decimal {
  return values.reduce((total, value) => total.plus(value), ZERO);
}

/**
 * BR-15. `before` is the last fill before the range; `inRange` are the
 * range's fills in odometer order. Distance runs from `before` (or the first
 * in-range reading) to the last in-range reading; km per liter divides it by
 * the liters bought after that starting reading.
 */
export function summarizeFuel(
  before: Fill | null,
  inRange: Fill[],
): FuelSummary {
  const totals = {
    entries: inRange.length,
    liters: sum(inRange.map(({ liters }) => liters)).toFixed(3),
    spend: sum(inRange.map(({ actualAmount }) => actualAmount)).toFixed(2),
  };
  const readings = inRange.filter((fill) => fill.odometer !== null);
  const start = before?.odometer ? before : readings.at(0);
  const end = readings.at(-1);
  if (!start?.odometer || !end?.odometer || start === end)
    return { ...totals, distance: null, kmPerLiter: null };
  const distance = end.odometer.minus(start.odometer);
  const afterStart = start === before ? readings : readings.slice(1);
  const liters = sum(afterStart.map((fill) => fill.liters));
  return {
    ...totals,
    distance: distance.toFixed(1),
    kmPerLiter: liters.isZero()
      ? null
      : distance
          .dividedBy(liters)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
          .toFixed(2),
  };
}
