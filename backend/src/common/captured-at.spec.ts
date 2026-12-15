import { describe, expect, it } from 'vitest';
import {
  CAPTURED_AT_GRACE_MS,
  CAPTURED_AT_MAX_AGE_MS,
  assertCapturedAt,
} from './captured-at.js';

const now = new Date('2026-12-08T04:00:00.000Z');
const at = (offsetMs: number): Date => new Date(now.getTime() + offsetMs);
const outOfRange = expect.objectContaining({
  code: 'CAPTURED_AT_OUT_OF_RANGE',
}) as unknown as Error;

describe('assertCapturedAt (BR-39)', () => {
  it('accepts now, the grace edge, and exactly 7 days ago', () => {
    expect(() => {
      assertCapturedAt(now, now);
      assertCapturedAt(at(CAPTURED_AT_GRACE_MS), now);
      assertCapturedAt(at(-CAPTURED_AT_MAX_AGE_MS), now);
    }).not.toThrow();
  });

  it('refuses a time past the grace', () => {
    expect(() => {
      assertCapturedAt(at(CAPTURED_AT_GRACE_MS + 1), now);
    }).toThrow(outOfRange);
  });

  it('refuses a time older than 7 days', () => {
    expect(() => {
      assertCapturedAt(at(-CAPTURED_AT_MAX_AGE_MS - 1), now);
    }).toThrow(outOfRange);
  });

  it('refuses an end before the trip start', () => {
    expect(() => {
      assertCapturedAt(at(-2), now, at(-1));
    }).toThrow(outOfRange);
  });
});
