import { expect, it } from 'vitest';
import { rangeOrMonth } from './date-range.js';

it.each([
  ['2026-11-30', '2026-11-01', '2026-11-30'],
  ['2028-02-10', '2028-02-01', '2028-02-29'],
  ['2026-12-01', '2026-12-01', '2026-12-31'],
])('defaults to the month of %s', (today, from, to) => {
  expect(rangeOrMonth({}, today)).toEqual({ from, to });
});

it('keeps a given range, even an open-ended one', () => {
  expect(rangeOrMonth({ from: '2026-01-01' }, '2026-11-30')).toEqual({
    from: '2026-01-01',
  });
});
