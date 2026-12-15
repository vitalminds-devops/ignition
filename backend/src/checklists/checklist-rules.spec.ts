import { describe, expect, it } from 'vitest';
import { Prisma } from '#src/generated/prisma/client.js';
import { tripDistance, tripDistanceWarning } from './checklist-rules.js';

const km = (value: string) => new Prisma.Decimal(value);

describe('tripDistance (BR-29)', () => {
  it('is odometer out minus in, to one decimal', () => {
    expect(tripDistance(km('1200.5'), km('1250')).toFixed(1)).toBe('49.5');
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
