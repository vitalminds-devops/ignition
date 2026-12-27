import { describe, expect, it } from 'vitest';
import { Prisma } from '#src/generated/prisma/client.js';
import {
  amountWarnings,
  odometerProblems,
  pricePerLiter,
} from './fuel-rules.js';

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

describe('amountWarnings (TC-14.7, TC-14.8)', () => {
  const amounts = (actualAmount: string, poAmount = actualAmount) => ({
    liters: new Prisma.Decimal('10'),
    poAmount: new Prisma.Decimal(poAmount),
    actualAmount: new Prisma.Decimal(actualAmount),
  });

  it.each(['300.00', '1500.00'])('accepts ₱%s for 10 L', (actual) => {
    expect(amountWarnings(amounts(actual))).toEqual([]);
  });

  it.each([
    ['299.90', '₱29.99'],
    ['1500.10', '₱150.01'],
    ['12345678.90', '₱1,234,567.89'],
  ])('asks about ₱%s for 10 L', (actual, price) => {
    const [warning, ...others] = amountWarnings(amounts(actual));
    expect(others).toEqual([]);
    expect(warning).toMatchObject({
      code: 'FUEL_PRICE_UNUSUAL',
      field: 'liters',
    });
    expect(warning.message).toContain(price + ' per liter');
  });

  it('asks only past 10% above the PO amount', () => {
    expect(amountWarnings(amounts('1100.00', '1000.00'))).toEqual([]);
    expect(amountWarnings(amounts('1100.01', '1000.00'))).toMatchObject([
      { code: 'FUEL_ABOVE_PO', field: 'actualAmount' },
    ]);
  });

  it('asks an edit only about the amounts it changes', () => {
    const saved = amounts('9000.00', '1000.00');
    expect(amountWarnings(amounts('9000.0', '1000.0'), saved)).toEqual([]);
    expect(amountWarnings(amounts('9000', '1500'), saved)).toMatchObject([
      { code: 'FUEL_ABOVE_PO' },
    ]);
    expect(amountWarnings(amounts('8000', '1000'), saved)).toHaveLength(2);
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
