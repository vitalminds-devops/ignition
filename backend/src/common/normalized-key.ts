import { ApiException } from './api-error.js';

export const PLATE_KEY_LIMIT = 20;
export const LICENSE_KEY_LIMIT = 50;
export const VENDOR_KEY_LIMIT = 150;
export const LOOKUP_KEY_LIMIT = 100;

/** PostgreSQL varchar limits count Unicode code points. */
export function exceedsCharacterLimit(value: string, max: number): boolean {
  return Array.from(value).length > max;
}

export function checkedKey(key: string, field: string, max: number): string {
  if (exceedsCharacterLimit(key, max)) {
    const message = `Use ${String(max)} characters or fewer after normalization.`;
    throw new ApiException(400, 'VALIDATION_FAILED', {
      message,
      details: [{ field, message }],
    });
  }
  return key;
}
