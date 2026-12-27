import { z } from 'zod';
import { ApiException } from './api-error.js';

export const WARNING_CODES = [
  'ODOMETER_JUMP',
  'ODOMETER_BELOW_LATEST',
  'LICENSE_EXPIRED',
  'TRIP_DISTANCE_HIGH',
  'APPROVAL_WILL_RESET',
  'JO_NUMBER_JUMP',
  'FUEL_PRICE_UNUSUAL',
  'FUEL_ABOVE_PO',
] as const;
export type WarningCode = (typeof WARNING_CODES)[number];

/** The optional `confirmWarnings` field of a request body. */
export const confirmWarningsSchema = z
  .array(z.enum(WARNING_CODES))
  .max(WARNING_CODES.length)
  .default([]);

export interface Warning {
  code: WarningCode;
  field: string;
  message: string;
}

/**
 * Soft rules: refuses with 422 CONFIRMATION_REQUIRED, listing every warning
 * the request hasn't confirmed; the client resends with their codes.
 */
export function assertConfirmed(
  warnings: readonly Warning[],
  confirmed: readonly WarningCode[],
): void {
  const pending = warnings.filter(({ code }) => !confirmed.includes(code));
  if (!pending.length) return;
  throw new ApiException(422, 'CONFIRMATION_REQUIRED', {
    message: 'Please confirm to continue.',
    details: pending.map(({ code, field, message }) => ({
      field,
      message,
      code,
    })),
  });
}
