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
  manilaDateTimeOccurrences,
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

it('validates and round-trips historical Manila wall times', () => {
  expect(fromManilaDateTimeInput('1944-01-01T09:00')).toBe(
    '1944-01-01T00:00:00.000Z',
  );
  expect(toManilaDateTimeInput(new Date('1944-01-01T00:00:00Z'))).toBe(
    '1944-01-01T09:00',
  );
  expect(fromManilaDateTimeInput('1977-03-28T00:00')).toBeUndefined();
  expect(fromManilaDateTimeInput('2026-02-31T10:00')).toBeUndefined();
  expect(fromManilaDateTimeInput('0000-01-01T10:00')).toBeUndefined();
  expect(manilaDateTimeOccurrences('1977-09-21T23:00')).toEqual([
    { instant: '1977-09-21T14:00:00.000Z', offset: 'UTC+09:00' },
    { instant: '1977-09-21T15:00:00.000Z', offset: 'UTC+08:00' },
  ]);
});

it('formats historical calendar days without a time-zone shift', () => {
  expect(formatManilaDate('1800-05-17')).toBe('17 May 1800');
});
