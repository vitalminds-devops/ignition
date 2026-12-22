import { describe, expect, it } from 'vitest';
import {
  assertExpiresAfterIssue,
  pickCurrentLicense,
} from './current-license.js';

function entry(
  id: string,
  expiresOn: string,
  createdAt: string,
  voidedAt: string | null = null,
) {
  return {
    id,
    expiresOn: new Date(`${expiresOn}T00:00:00.000Z`),
    createdAt: new Date(createdAt),
    voidedAt: voidedAt ? new Date(voidedAt) : null,
  };
}

describe('pickCurrentLicense (BR-41)', () => {
  it('picks the entry with the latest expiry', () => {
    const first = entry('first', '2026-06-01', '2021-06-01T00:00:00Z');
    const renewal = entry('renewal', '2031-06-01', '2026-05-01T00:00:00Z');
    expect(pickCurrentLicense([renewal, first])?.id).toBe('renewal');
  });

  it('counts an early renewal before the old license expires', () => {
    const old = entry('old', '2027-03-01', '2022-03-01T00:00:00Z');
    const early = entry('early', '2032-03-01', '2026-12-01T00:00:00Z');
    expect(pickCurrentLicense([old, early])?.id).toBe('early');
  });

  it('skips voided entries and falls back to the previous one', () => {
    const first = entry('first', '2026-06-01', '2021-06-01T00:00:00Z');
    const mistake = entry(
      'mistake',
      '2036-06-01',
      '2026-05-01T00:00:00Z',
      '2026-05-02T00:00:00Z',
    );
    expect(pickCurrentLicense([first, mistake])?.id).toBe('first');
  });

  it('takes the newest entry when two share an expiry', () => {
    const older = entry('older', '2031-06-01', '2026-05-01T00:00:00Z');
    const newer = entry('newer', '2031-06-01', '2026-05-03T00:00:00Z');
    expect(pickCurrentLicense([newer, older])?.id).toBe('newer');
    expect(pickCurrentLicense([older, newer])?.id).toBe('newer');
  });

  it('is null when every entry is voided', () => {
    const voided = entry(
      'voided',
      '2031-06-01',
      '2026-05-01T00:00:00Z',
      '2026-05-02T00:00:00Z',
    );
    expect(pickCurrentLicense([voided])).toBeNull();
    expect(pickCurrentLicense([])).toBeNull();
  });
});

describe('assertExpiresAfterIssue (AC-25.3)', () => {
  const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

  it('accepts a current license that expires after the issue date', () => {
    expect(() => {
      assertExpiresAfterIssue(day('2031-01-01'), day('2026-01-01'));
    }).not.toThrow();
    expect(() => {
      assertExpiresAfterIssue(day('2031-01-01'), null);
    }).not.toThrow();
  });

  it('refuses one that expires on or before the issue date', () => {
    for (const expiresOn of ['2026-01-01', '2025-12-31'])
      expect(() => {
        assertExpiresAfterIssue(day(expiresOn), day('2026-01-01'));
      }).toThrow(/Change the issue date first/);
  });
});
