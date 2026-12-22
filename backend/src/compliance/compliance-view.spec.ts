import { describe, expect, it } from 'vitest';
import type { ComplianceType } from '#src/generated/prisma/enums.js';
import { compareUrgency, matchesFilters } from './compliance-list.js';
import { fromDay, vehicleCompliance } from './compliance-view.js';
import { periodDocumentsIssue } from './compliance.schemas.js';

const today = '2026-12-01';
const windowDays = 30;
const active = (type: ComplianceType) => ({
  type,
  startDate: fromDay('2026-01-01'),
  endDate: fromDay('2027-06-30'),
});
const covered = [active('REGISTRATION'), active('INSURANCE')];

describe('vehicleCompliance with top load (BR-08, BR-40)', () => {
  it('needs all three types Active when the vehicle has a top load', () => {
    const missing = vehicleCompliance(covered, {
      today,
      windowDays,
      hasTopLoad: true,
    });
    expect(missing.overall).toBe('MISSING');
    expect(missing.topLoad.status).toBe('MISSING');

    const compliant = vehicleCompliance([...covered, active('TOP_LOAD')], {
      today,
      windowDays,
      hasTopLoad: true,
    });
    expect(compliant.overall).toBe('COMPLIANT');
    expect(compliant.topLoad).toEqual({
      status: 'ACTIVE',
      endDate: '2027-06-30',
      daysLeft: 211,
    });
  });

  it('ignores top load without one, even over existing periods', () => {
    const expiredTopLoad = {
      type: 'TOP_LOAD' as const,
      startDate: fromDay('2025-01-01'),
      endDate: fromDay('2025-12-31'),
    };
    const state = vehicleCompliance([...covered, expiredTopLoad], {
      today,
      windowDays,
      hasTopLoad: false,
    });
    expect(state.overall).toBe('COMPLIANT');
    expect(state.topLoad).toEqual({
      status: 'NOT_APPLICABLE',
      endDate: null,
      daysLeft: null,
    });
  });
});

describe('compliance board with top load', () => {
  const row = (
    plateNumber: string,
    hasTopLoad: boolean,
    daysLeftEnd: string,
  ) => ({
    vehicle: { plateNumber },
    ...vehicleCompliance(
      [
        { ...active('REGISTRATION'), endDate: fromDay(daysLeftEnd) },
        active('INSURANCE'),
        active('TOP_LOAD'),
      ],
      { today, windowDays, hasTopLoad },
    ),
  });
  const query = { page: 1, pageSize: 20, sort: 'daysLeft:asc' as const };

  it('sorts by days left without treating Not applicable as most urgent', () => {
    const soon = row('BBB 0002', false, '2026-12-10');
    const later = row('AAA 0001', false, '2026-12-20');
    expect(compareUrgency(soon, later, query.sort)).toBeLessThan(0);
  });

  it('filters by the top load status', () => {
    const without = row('AAA 0001', false, '2027-06-30');
    const withTopLoad = row('BBB 0002', true, '2027-06-30');
    const filter = { ...query, type: 'TOP_LOAD' as const };
    expect(
      matchesFilters(without, { ...filter, status: 'NOT_APPLICABLE' }),
    ).toBe(true);
    expect(
      matchesFilters(withTopLoad, { ...filter, status: 'NOT_APPLICABLE' }),
    ).toBe(false);
    expect(matchesFilters(withTopLoad, { ...filter, status: 'ACTIVE' })).toBe(
      true,
    );
  });
});

it('gives a top load period one document (AC-46.1)', () => {
  expect(
    periodDocumentsIssue({ type: 'TOP_LOAD', documentFileId: 'a' }),
  ).toBeUndefined();
  expect(
    periodDocumentsIssue({
      type: 'TOP_LOAD',
      documentFileId: 'a',
      crDocumentFileId: 'b',
    }),
  ).toBe('Top load periods have one document.');
});
