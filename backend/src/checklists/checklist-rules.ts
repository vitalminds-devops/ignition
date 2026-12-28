import type { Warning } from '#src/common/confirmations.js';
import type { Prisma } from '#src/generated/prisma/client.js';

const HIGH_TRIP_KM = 1_000;
const MAX_TRIP_KM = 10_000;

/** BR-29: odometer out minus odometer in. Both carry one decimal, so the difference does too. */
export function tripDistance(
  odometerIn: Prisma.Decimal,
  odometerOut: Prisma.Decimal,
): Prisma.Decimal {
  return odometerOut.minus(odometerIn);
}

/** BR-42: a trip over 10,000 km is refused, not confirmed. */
export function isTripTooLong(distance: Prisma.Decimal): boolean {
  return distance.greaterThan(MAX_TRIP_KM);
}

/** AC-28.3: a trip over 1,000 km is confirmed before it's saved. */
export function tripDistanceWarning(distance: Prisma.Decimal): Warning | null {
  if (!distance.greaterThan(HIGH_TRIP_KM)) return null;
  return {
    code: 'TRIP_DISTANCE_HIGH',
    field: 'odometerOut',
    message: `This trip is ${distance.toFixed(1)} km, over 1,000 km. Check the odometer out.`,
  };
}
