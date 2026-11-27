import { tz, TZDate } from '@date-fns/tz';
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
const dateOnly = z.iso.date();

export function parseManilaDate(value: string): Date | undefined {
  return dateOnly.safeParse(value).success
    ? new TZDate(value + 'T00:00:00+08:00', MANILA_TIME_ZONE)
    : undefined;
}

export function manilaToday(now = new Date()): string {
  return format(now, 'yyyy-MM-dd', { in: MANILA });
}

export function formatManilaDate(value: Date | string): string {
  const date =
    typeof value === 'string'
      ? (parseManilaDate(value) ?? new Date(value))
      : value;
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
