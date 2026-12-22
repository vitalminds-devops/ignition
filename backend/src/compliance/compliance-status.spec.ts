import { describe, expect, it } from 'vitest';
import {
  computeOverall,
  computePeriodCoverage,
  computeTypeState,
  manilaDate,
} from './compliance-status.js';

const today = '2026-11-30';
const period = (startDate: string, endDate: string) => ({ startDate, endDate });

describe('computeTypeState (TC-BR-08)', () => {
  it.each([
    [
      'no periods',
      [],
      30,
      { status: 'MISSING', endDate: null, daysLeft: null },
    ],
    [
      'only a future period',
      [period('2026-12-05', '2027-12-04')],
      30,
      { status: 'UPCOMING', endDate: '2027-12-04', daysLeft: null },
    ],
    [
      'coverage ending more than the window away',
      [period('2026-06-01', '2027-05-31')],
      30,
      { status: 'ACTIVE', endDate: '2027-05-31', daysLeft: 182 },
    ],
    [
      'coverage ending exactly at the window',
      [period('2026-01-01', '2026-12-30')],
      30,
      { status: 'EXPIRING_SOON', endDate: '2026-12-30', daysLeft: 30 },
    ],
    [
      'coverage ending one day past the window',
      [period('2026-01-01', '2026-12-31')],
      30,
      { status: 'ACTIVE', endDate: '2026-12-31', daysLeft: 31 },
    ],
    [
      'a changed window of 60 days',
      [period('2026-01-01', '2026-12-31')],
      60,
      { status: 'EXPIRING_SOON', endDate: '2026-12-31', daysLeft: 31 },
    ],
    [
      'an end date of today, still covered',
      [period('2025-12-01', '2026-11-30')],
      30,
      { status: 'EXPIRING_SOON', endDate: '2026-11-30', daysLeft: 0 },
    ],
    [
      'an end date of yesterday',
      [period('2025-11-30', '2026-11-29')],
      30,
      { status: 'EXPIRED', endDate: '2026-11-29', daysLeft: -1 },
    ],
    [
      'an expired period and a later upcoming one',
      [period('2025-01-01', '2025-12-31'), period('2026-12-15', '2027-12-14')],
      30,
      { status: 'EXPIRED', endDate: '2025-12-31', daysLeft: -334 },
    ],
  ] as const)('%s', (_case, periods, windowDays, expected) => {
    expect(computeTypeState([...periods], today, windowDays)).toEqual(expected);
  });

  it('continues coverage into a renewal that starts the day after (TC-10.2)', () => {
    const state = computeTypeState(
      [period('2026-12-11', '2027-12-10'), period('2025-12-11', '2026-12-10')],
      today,
      30,
    );
    expect(state).toEqual({
      status: 'ACTIVE',
      endDate: '2027-12-10',
      daysLeft: 375,
    });
  });

  it('continues coverage into a renewal that starts on the end date (AC-10.1)', () => {
    const state = computeTypeState(
      [period('2025-12-10', '2026-12-10'), period('2026-12-10', '2027-12-10')],
      today,
      30,
    );
    expect(state.status).toBe('ACTIVE');
    expect(state.endDate).toBe('2027-12-10');
  });

  it('stops coverage at a gap', () => {
    const state = computeTypeState(
      [period('2025-12-11', '2026-12-10'), period('2026-12-12', '2027-12-11')],
      today,
      30,
    );
    expect(state).toEqual({
      status: 'EXPIRING_SOON',
      endDate: '2026-12-10',
      daysLeft: 10,
    });
  });
});

describe('computeOverall', () => {
  it.each([
    ['ACTIVE', 'ACTIVE', 'NOT_APPLICABLE', 'COMPLIANT'],
    ['ACTIVE', 'EXPIRING_SOON', 'NOT_APPLICABLE', 'EXPIRING_SOON'],
    ['EXPIRING_SOON', 'UPCOMING', 'NOT_APPLICABLE', 'MISSING'],
    ['MISSING', 'ACTIVE', 'NOT_APPLICABLE', 'MISSING'],
    ['MISSING', 'EXPIRED', 'NOT_APPLICABLE', 'EXPIRED'],
    ['EXPIRED', 'ACTIVE', 'NOT_APPLICABLE', 'EXPIRED'],
    ['ACTIVE', 'ACTIVE', 'ACTIVE', 'COMPLIANT'],
    ['ACTIVE', 'ACTIVE', 'MISSING', 'MISSING'],
    ['ACTIVE', 'ACTIVE', 'EXPIRING_SOON', 'EXPIRING_SOON'],
    ['ACTIVE', 'EXPIRING_SOON', 'EXPIRED', 'EXPIRED'],
  ] as const)(
    '%s, %s, and top load %s are %s',
    (registration, insurance, topLoad, overall) => {
      expect(computeOverall([registration, insurance, topLoad])).toBe(overall);
    },
  );
});

it('gives each period its own coverage', () => {
  expect(
    computePeriodCoverage(period('2026-12-01', '2027-11-30'), 'ACTIVE', today),
  ).toBe('UPCOMING');
  expect(
    computePeriodCoverage(period('2025-01-01', '2025-12-31'), 'ACTIVE', today),
  ).toBe('EXPIRED');
  expect(
    computePeriodCoverage(
      period('2026-01-01', '2026-12-15'),
      'EXPIRING_SOON',
      today,
    ),
  ).toBe('EXPIRING_SOON');
});

it('takes today in Asia/Manila (NFR-12)', () => {
  expect(manilaDate(new Date('2026-11-30T15:59:59.000Z'))).toBe('2026-11-30');
  expect(manilaDate(new Date('2026-11-30T16:00:00.000Z'))).toBe('2026-12-01');
});
