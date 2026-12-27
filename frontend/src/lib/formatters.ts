import { tz, tzOffset } from '@date-fns/tz';
import { format, isValid } from 'date-fns';
import { z } from 'zod';

export const MANILA_TIME_ZONE = 'Asia/Manila';
const MANILA = tz(MANILA_TIME_ZONE);
const LOCALE = 'en-PH';
const MONEY = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'PHP',
});
const LITERS = new Intl.NumberFormat(LOCALE, {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});
const ODOMETER = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 });
const UTC = tz('UTC');
const dateOnly = z.iso.date().refine((value) => !value.startsWith('0000-'));

export function parseCalendarDay(value: string): Date | undefined {
  return dateOnly.safeParse(value).success
    ? new Date(value + 'T00:00:00Z')
    : undefined;
}

export function shiftCalendarDay(
  value: string,
  days: number,
): string | undefined {
  const date = parseCalendarDay(value);
  if (!date) return undefined;
  date.setUTCDate(date.getUTCDate() + days);
  if (date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999)
    return undefined;
  return date.toISOString().slice(0, 10);
}

export function manilaToday(now = new Date()): string {
  return format(now, 'yyyy-MM-dd', { in: MANILA });
}

/** BR-43: work records can't be dated before this day. */
export const EARLIEST_WORK_DAY = '2000-01-01';

/** BR-43: why a job order, stock, trip, or car wash date is refused, if it is. */
export function workDayError(
  day: string,
  today = manilaToday(),
): string | undefined {
  if (!parseCalendarDay(day)) return 'Choose a date.';
  if (day > today) return 'Choose today or an earlier date.';
  if (day < EARLIEST_WORK_DAY)
    return 'Choose a date on or after 1 January 2000.';
}

export function formatManilaDate(value: Date | string): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const day = parseCalendarDay(value);
    return day ? format(day, 'd MMM yyyy', { in: UTC }) : '—';
  }
  const date = typeof value === 'string' ? new Date(value) : value;
  return isValid(date) ? format(date, 'd MMM yyyy', { in: MANILA }) : '—';
}

export function formatMoney({
  amount,
}: {
  amount: string;
  currency: 'PHP';
}): string {
  if (!/^-?\d+(\.\d{1,2})?$/.test(amount)) return '—';
  const [integer, fraction = ''] = amount.split('.');
  // Format the whole pesos as an integer and splice the exact cents into
  // Intl's locale-aware result. Preserve the minus sign for values below one peso.
  const whole = BigInt(integer);
  const unsignedZero = whole === 0n && integer.startsWith('-') ? -0 : whole;
  return MONEY.formatToParts(unsignedZero)
    .map((part) =>
      part.type === 'fraction' ? fraction.padEnd(2, '0') : part.value,
    )
    .join('');
}

export function formatLiters(value: string | number): string {
  const amount =
    typeof value === 'string' && !value.trim() ? NaN : Number(value);
  return Number.isFinite(amount) ? LITERS.format(amount) + ' L' : '—';
}

export function formatOdometer(value: string | number): string {
  const amount =
    typeof value === 'string' && !value.trim() ? NaN : Number(value);
  return Number.isFinite(amount) ? ODOMETER.format(amount) + ' km' : '—';
}

/** "24 Nov 2026, 9:30 AM" in Manila. */
export function formatManilaDateTime(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return isValid(date)
    ? format(date, 'd MMM yyyy, h:mm a', { in: MANILA })
    : '—';
}

/** A date and time in the trip form's Manila wall-clock format. */
export function toManilaDateTimeInput(date: Date): string {
  return format(date, "yyyy-MM-dd'T'HH:mm", { in: MANILA });
}

/** A Manila wall-clock date and time converted to an ISO timestamp in UTC. */
export function fromManilaDateTimeInput(value: string): string | undefined {
  const options = manilaDateTimeOccurrences(value);
  return options.length === 1 ? options[0].instant : undefined;
}

const offsetNames = new Intl.DateTimeFormat('en-US', {
  timeZone: MANILA_TIME_ZONE,
  timeZoneName: 'longOffset',
});

/** Verify each candidate against the wall time to detect gaps and repeated times. */
export function manilaDateTimeOccurrences(
  value: string,
): { instant: string; offset: string }[] {
  if (
    !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) ||
    !parseCalendarDay(value.slice(0, 10))
  )
    return [];
  const wall = Date.parse(value + ':00Z');
  const day = 86_400_000;
  // Manila's historical transitions, including its date-line change, are
  // separated by more than two days. Sample offsets on both sides.
  const offsets = new Set(
    [wall - day, wall, wall + day].map((time) =>
      tzOffset(MANILA_TIME_ZONE, new Date(time)),
    ),
  );
  return [...offsets]
    .flatMap((offset) => {
      const date = new Date(wall - Math.round(offset * 60_000));
      if (
        !isValid(date) ||
        date.getUTCFullYear() < 1 ||
        date.getUTCFullYear() > 9999 ||
        toManilaDateTimeInput(date) !== value
      )
        return [];
      return [{ instant: date.toISOString(), offset: manilaOffsetName(date) }];
    })
    .sort((a, b) => a.instant.localeCompare(b.instant));
}

export function manilaOffsetName(date: Date): string {
  return (
    offsetNames
      .formatToParts(date)
      .find(({ type }) => type === 'timeZoneName')
      ?.value.replace('GMT', 'UTC') ?? ''
  );
}
