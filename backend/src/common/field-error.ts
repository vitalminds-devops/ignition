import { ApiException } from './api-error.js';

export function invalidField(field: string, message: string): ApiException {
  return new ApiException(400, 'VALIDATION_FAILED', {
    message: 'Some fields are invalid.',
    details: [{ field, message }],
  });
}

/** BR-43: work records can't be dated before this day. */
export const EARLIEST_WORK_DAY = '2000-01-01';
export const TOO_EARLY_MESSAGE = 'Choose a date on or after 1 January 2000.';

/** BR-43: a job order, stock, or car wash date from 2000 up to Manila today. */
export function assertWorkDay(
  day: string | undefined,
  today: string,
  field: string,
): void {
  assertDayAtMost(day, today, field);
  if (day !== undefined && day < EARLIEST_WORK_DAY)
    throw invalidField(field, TOO_EARLY_MESSAGE);
}

export function assertDayAtMost(
  day: string | undefined,
  latest: string,
  field: string,
): void {
  if (day !== undefined && day > latest) {
    throw invalidField(field, 'Choose today or an earlier date.');
  }
}
