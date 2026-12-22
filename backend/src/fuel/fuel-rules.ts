import type { Warning } from '#src/common/confirmations.js';
import { Prisma } from '#src/generated/prisma/client.js';

const JUMP_LIMIT_KM = 2_000;
const kmFormat = new Intl.NumberFormat('en-PH', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const dayFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

export interface Reading {
  odometer: Prisma.Decimal;
  /** `YYYY-MM-DD` */
  purchaseDate: string;
}

export interface OdometerError {
  code: 'ODOMETER_BELOW_PREVIOUS' | 'ODOMETER_ABOVE_NEXT';
  message: string;
}

/** AC-14.6: actual amount ÷ liters, rounded to the centavo. */
export function pricePerLiter(
  actualAmount: Prisma.Decimal,
  liters: Prisma.Decimal,
): string {
  const centavos = BigInt(actualAmount.toFixed(2).replace('.', ''));
  const milliliters = BigInt(liters.toFixed(3).replace('.', ''));
  const numerator = centavos * 1000n;
  const quotient = numerator / milliliters;
  const remainder = numerator % milliliters;
  const rounded = 2n * remainder >= milliliters ? quotient + 1n : quotient;
  return `${String(rounded / 100n)}.${String(rounded % 100n).padStart(2, '0')}`;
}

function describe(reading: Reading): string {
  return `${kmFormat.format(reading.odometer.toNumber())} km on ${dayFormat.format(new Date(reading.purchaseDate + 'T00:00:00Z'))}`;
}

/**
 * AC-14.3 and AC-14.4: a reading can't go below the previous entry or, when
 * back-dated, above the next one; more than 2,000 km over the previous one
 * is a warning the officer confirms.
 */
export function odometerProblems(
  odometer: Prisma.Decimal,
  { previous, next }: { previous: Reading | null; next: Reading | null },
): { error: OdometerError | null; warning: Warning | null } {
  if (previous && odometer.lessThan(previous.odometer))
    return {
      error: {
        code: 'ODOMETER_BELOW_PREVIOUS',
        message: `The previous reading is ${describe(previous)}.`,
      },
      warning: null,
    };
  if (next && odometer.greaterThan(next.odometer))
    return {
      error: {
        code: 'ODOMETER_ABOVE_NEXT',
        message: `The next reading is ${describe(next)}.`,
      },
      warning: null,
    };
  const isJump =
    previous !== null &&
    odometer.minus(previous.odometer).greaterThan(JUMP_LIMIT_KM);
  return {
    error: null,
    warning: isJump
      ? {
          code: 'ODOMETER_JUMP',
          field: 'odometer',
          message: `This is more than 2,000 km above the previous reading, ${describe(previous)}.`,
        }
      : null,
  };
}
