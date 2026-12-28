import { describe, expect, it } from 'vitest';
import {
  latestBirthdate,
  licenseStatus,
  maskLicenseNumber,
  toE164Mobile,
  toLicenseKey,
} from './driver-rules.js';

describe('licenseStatus', () => {
  it('is valid outside the reminder window', () => {
    expect(licenseStatus('2027-01-31', '2026-11-30', 30)).toBe('VALID');
  });

  it('is expiring soon inside the window and on the expiry day', () => {
    expect(licenseStatus('2026-12-30', '2026-11-30', 30)).toBe('EXPIRING_SOON');
    expect(licenseStatus('2026-11-30', '2026-11-30', 30)).toBe('EXPIRING_SOON');
  });

  it('is expired the day after the expiry date', () => {
    expect(licenseStatus('2026-11-29', '2026-11-30', 30)).toBe('EXPIRED');
  });
});

describe('latestBirthdate (TC-BR-44)', () => {
  it('is the same day 18 years earlier', () => {
    expect(latestBirthdate('2026-11-30')).toBe('2008-11-30');
  });

  it('puts someone born on 1 March after 29 February in a leap year', () => {
    expect('2010-02-28' <= latestBirthdate('2028-02-29')).toBe(true);
    expect('2010-03-01' <= latestBirthdate('2028-02-29')).toBe(false);
  });
});

describe('toLicenseKey', () => {
  it('ignores case and spaces', () => {
    expect(toLicenseKey(' n01 23-456789 ')).toBe('N0123-456789');
  });
});

describe('maskLicenseNumber', () => {
  it('keeps only the last four characters', () => {
    expect(maskLicenseNumber('N01-23-456789')).toBe('••••6789');
  });
});

describe('toE164Mobile', () => {
  it.each([
    ['09171234567', '+639171234567'],
    ['+639171234567', '+639171234567'],
    ['0917 123 4567', '+639171234567'],
  ])('accepts %s', (input, expected) => {
    expect(toE164Mobile(input)).toBe(expected);
  });

  it.each(['9171234567', '0817123456', '+63917123456', '091712345678'])(
    'rejects %s',
    (input) => {
      expect(toE164Mobile(input)).toBeNull();
    },
  );
});
