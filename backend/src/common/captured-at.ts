import { z } from 'zod';
import { ApiException } from './api-error.js';

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** Phones run a little fast; an immediate send must not be refused for it. */
export const CAPTURED_AT_GRACE_MS = 5 * MINUTE_MS;
export const CAPTURED_AT_MAX_AGE_MS = 7 * DAY_MS;

/** BR-39: when an offline entry was captured on the phone. */
export const capturedAtSchema = z.iso
  .datetime()
  .pipe(z.coerce.date())
  .optional();

function outOfRange(
  code: 'FUTURE' | 'EXPIRED' | 'BEFORE_START',
  message: string,
): ApiException {
  return new ApiException(422, 'CAPTURED_AT_OUT_OF_RANGE', {
    message,
    details: [{ field: 'capturedAt', code, message }],
  });
}

/**
 * BR-39: not in the future (beyond the grace), at most 7 days old, and, for an
 * end trip, not before the trip start.
 */
export function assertCapturedAt(
  capturedAt: Date,
  now: Date,
  notBefore?: Date,
): void {
  const time = capturedAt.getTime();
  if (time > now.getTime() + CAPTURED_AT_GRACE_MS)
    throw outOfRange('FUTURE', 'The capture time is in the future.');
  if (time < now.getTime() - CAPTURED_AT_MAX_AGE_MS)
    throw outOfRange('EXPIRED', 'The capture time is more than 7 days ago.');
  if (notBefore && time < notBefore.getTime())
    throw outOfRange(
      'BEFORE_START',
      'The capture time is before the trip started.',
    );
}
