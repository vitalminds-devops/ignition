import { describe, expect, it } from 'vitest';
import { Prisma } from '#src/generated/prisma/client.js';
import {
  isTripTooLong,
  tripDistance,
  tripDistanceWarning,
} from './checklist-rules.js';

const km = (value: string) => new Prisma.Decimal(value);

describe('tripDistance (BR-29)', () => {
  it('is odometer out minus in, to one decimal', () => {
    expect(tripDistance(km('1200.5'), km('1250')).toFixed(1)).toBe('49.5');
  });
});

describe('isTripTooLong (TC-28.4)', () => {
  it('allows exactly 10,000 km and refuses more', () => {
    expect(isTripTooLong(km('10000.0'))).toBe(false);
    expect(isTripTooLong(km('10000.1'))).toBe(true);
  });
});

describe('tripDistanceWarning (TC-28.3)', () => {
  it('asks nothing at exactly 1,000 km', () => {
    expect(tripDistanceWarning(km('1000.0'))).toBeNull();
  });

  it('asks to confirm above 1,000 km', () => {
    expect(tripDistanceWarning(km('1000.1'))).toMatchObject({
      code: 'TRIP_DISTANCE_HIGH',
      field: 'odometerOut',
    });
  });
});
