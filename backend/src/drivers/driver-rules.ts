import type { Day } from '#src/compliance/compliance-status.js';

export type LicenseStatus = 'VALID' | 'EXPIRING_SOON' | 'EXPIRED';

const DAY_MS = 86_400_000;
const MIN_DRIVER_AGE = 18;
const VISIBLE_LICENSE_DIGITS = 4;
// AC-25.1: 09XXXXXXXXX or +639XXXXXXXXX, stored as E.164.
const LOCAL_MOBILE = /^09(\d{9})$/;
const E164_MOBILE = /^\+639(\d{9})$/;

export function daysUntil(today: Day, day: Day): number {
  return Math.round((Date.parse(day) - Date.parse(today)) / DAY_MS);
}

/** A license is valid through its expiry date; Expiring soon inside the reminder window (BR-09). */
export function licenseStatus(
  expiresOn: Day,
  today: Day,
  windowDays: number,
): LicenseStatus {
  const daysLeft = daysUntil(today, expiresOn);
  if (daysLeft < 0) return 'EXPIRED';
  return daysLeft <= windowDays ? 'EXPIRING_SOON' : 'VALID';
}

/** BR-44: the latest birthdate of someone who is at least 18 today. */
export function latestBirthdate(today: Day): Day {
  const year = Number(today.slice(0, 4)) - MIN_DRIVER_AGE;
  return String(year) + today.slice(4);
}

/** AC-25.2: license numbers match ignoring case and spaces. */
export function toLicenseKey(licenseNumber: string): string {
  return licenseNumber.replace(/\s+/g, '').toUpperCase();
}

/** `••••6789` for roles that can't read the license number. */
export function maskLicenseNumber(licenseNumber: string): string {
  return '••••' + licenseNumber.slice(-VISIBLE_LICENSE_DIGITS);
}

/** `09171234567` or `+639171234567` → `+639171234567`; anything else → null. */
export function toE164Mobile(input: string): string | null {
  const compact = input.replace(/[\s-]/g, '');
  const digits =
    LOCAL_MOBILE.exec(compact)?.[1] ?? E164_MOBILE.exec(compact)?.[1];
  return digits ? '+639' + digits : null;
}
