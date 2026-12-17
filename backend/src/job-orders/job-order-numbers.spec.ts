import { expect, it } from 'vitest';
import { numberJumpWarnings } from './job-order-numbers.js';

it('warns when an entered JO number is more than 100 after the last one used', () => {
  expect(numberJumpWarnings(2026, 12, 112)).toEqual([]);
  expect(numberJumpWarnings(2026, 12, 5)).toEqual([]);
  expect(numberJumpWarnings(2026, 12, undefined)).toEqual([]);
  expect(numberJumpWarnings(2026, 12, 113)).toEqual([
    {
      code: 'JO_NUMBER_JUMP',
      field: 'numberSeq',
      message:
        'JO-2026-0113 is more than 100 after the last JO number used in 2026 (JO-2026-0012). Check it before saving.',
    },
  ]);
  expect(numberJumpWarnings(2026, 0, 137)[0]?.message).toBe(
    'JO-2026-0137 is more than 100 after the last JO number used in 2026 (none yet). Check it before saving.',
  );
});
