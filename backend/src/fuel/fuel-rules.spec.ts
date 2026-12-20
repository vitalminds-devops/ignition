import { describe, expect, it } from 'vitest';
import { Prisma } from '#src/generated/prisma/client.js';
import { odometerProblems, pricePerLiter } from './fuel-rules.js';

const reading = (value: string, purchaseDate = '2026-11-10') => ({
  odometer: new Prisma.Decimal(value),
  purchaseDate,
});

describe('pricePerLiter (TC-14.6)', () => {
  it.each([
    ['9999999999999999.99', '0.008', '1249999999999999998.75'],
    ['1.01', '2', '0.51'],
  ])('rounds %s divided by %s exactly once', (amount, liters, expected) => {
    expect(
      pricePerLiter(new Prisma.Decimal(amount), new Prisma.Decimal(liters)),
    ).toBe(expected);
  });
  it('divides the actual amount by liters to the centavo', () => {
    expect(
      pricePerLiter(
        new Prisma.Decimal('1985.40'),
        new Prisma.Decimal('38.250'),
      ),
    ).toBe('51.91');
  });
});

describe('odometerProblems (TC-14.3, TC-14.4)', () => {
  it('accepts a reading between its neighbors within 2,000 km', () => {
    expect(
      odometerProblems(new Prisma.Decimal('1500'), {
        previous: reading('1000'),
        next: reading('1800', '2026-11-20'),
      }),
    ).toEqual({ error: null, warning: null });
  });

  it('refuses a reading below the previous entry and names it', () => {
    expect(
      odometerProblems(new Prisma.Decimal('999.9'), {
        previous: reading('1000'),
        next: null,
      }).error,
    ).toMatchObject({
      code: 'ODOMETER_BELOW_PREVIOUS',
      message: 'The previous reading is 1,000.0 km on 10 Nov 2026.',
    });
  });

  it('refuses a back-dated reading above the next entry', () => {
    expect(
      odometerProblems(new Prisma.Decimal('1900'), {
        previous: reading('1000'),
        next: reading('1800', '2026-11-20'),
      }).error,
    ).toMatchObject({
      code: 'ODOMETER_ABOVE_NEXT',
      message: 'The next reading is 1,800.0 km on 20 Nov 2026.',
    });
  });

  it('accepts an equal reading on either side', () => {
    expect(
      odometerProblems(new Prisma.Decimal('1000'), {
        previous: reading('1000'),
        next: reading('1000'),
      }).error,
    ).toBeNull();
  });

  it('warns past 2,000 km over the previous reading, not at exactly 2,000', () => {
    const neighbors = { previous: reading('1000'), next: null };
    expect(
      odometerProblems(new Prisma.Decimal('3000'), neighbors).warning,
    ).toBeNull();
    expect(
      odometerProblems(new Prisma.Decimal('3000.1'), neighbors).warning,
    ).toMatchObject({ code: 'ODOMETER_JUMP', field: 'odometer' });
  });

  it('has nothing to compare for a vehicle’s first entry', () => {
    expect(
      odometerProblems(new Prisma.Decimal('5'), { previous: null, next: null }),
    ).toEqual({ error: null, warning: null });
  });
});
