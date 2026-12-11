import { expect, it } from 'vitest';
import {
  formatLiters,
  formatManilaDateTime,
  fromManilaDateTimeInput,
  toManilaDateTimeInput,
  formatManilaDate,
  formatMoney,
  formatOdometer,
  manilaToday,
} from './formatters';

it('formats a Manila date and changes day at midnight UTC+8', () => {
  expect(formatManilaDate('2026-11-24')).toBe('24 Nov 2026');
  expect(manilaToday(new Date('2026-11-23T15:59:59Z'))).toBe('2026-11-23');
  expect(manilaToday(new Date('2026-11-23T16:00:00Z'))).toBe('2026-11-24');
  expect(formatManilaDate('2026-11-23T16:00:00Z')).toBe('24 Nov 2026');
});

it('formats exact PHP cents and en-PH fleet quantities', () => {
  expect(formatMoney({ amount: '1234.50', currency: 'PHP' })).toBe('₱1,234.50');
  expect(formatMoney({ amount: '1234567890123456.78', currency: 'PHP' })).toBe(
    '₱1,234,567,890,123,456.78',
  );
  expect(formatMoney({ amount: '-0.25', currency: 'PHP' })).toBe('-₱0.25');
  expect(formatLiters('8.2')).toBe('8.200 L');
  expect(formatOdometer('48231.5')).toBe('48,231.5 km');
});

it('reads and writes trip times as Manila time', () => {
  const start = new Date('2026-11-30T16:30:00.000Z');
  expect(toManilaDateTimeInput(start)).toBe('2026-12-01T00:30');
  expect(fromManilaDateTimeInput('2026-12-01T00:30')).toBe(
    '2026-11-30T16:30:00.000Z',
  );
  expect(fromManilaDateTimeInput('2026-12-01')).toBeUndefined();
  expect(formatManilaDateTime(start)).toBe('1 Dec 2026, 12:30 AM');
});
