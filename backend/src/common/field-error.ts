import { ApiException } from './api-error.js';

export function invalidField(field: string, message: string): ApiException {
  return new ApiException(400, 'VALIDATION_FAILED', {
    message: 'Some fields are invalid.',
    details: [{ field, message }],
  });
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
