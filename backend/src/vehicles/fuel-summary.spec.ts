import { describe, expect, it } from 'vitest';
import { Prisma } from '#src/generated/prisma/client.js';
import { summarizeFuel } from './fuel-summary.js';

const fill = (odometer: string, liters: string, actualAmount = '100.00') => ({
  odometer: new Prisma.Decimal(odometer),
  liters: new Prisma.Decimal(liters),
  actualAmount: new Prisma.Decimal(actualAmount),
});

describe('summarizeFuel (TC-BR-15, TC-06.2)', () => {
  it('measures from the last reading before the range', () => {
    expect(
      summarizeFuel(fill('1000', '30'), [
        fill('1300', '25', '1500.00'),
        fill('1600', '25', '1500.50'),
      ]),
    ).toEqual({
      entries: 2,
      liters: '50.000',
      spend: '3000.50',
      distance: '600.0',
      kmPerLiter: '12.00',
    });
  });

  it('uses the first reading in the range as the start when none is earlier, leaving out its liters', () => {
    expect(
      summarizeFuel(null, [fill('1000', '40'), fill('1450', '30')]),
    ).toEqual({
      entries: 2,
      liters: '70.000',
      spend: '200.00',
      distance: '450.0',
      kmPerLiter: '15.00',
    });
  });

  it('shows not enough data with fewer than two readings', () => {
    expect(summarizeFuel(null, [fill('1000', '40')])).toMatchObject({
      entries: 1,
      liters: '40.000',
      distance: null,
      kmPerLiter: null,
    });
    expect(summarizeFuel(fill('900', '10'), [])).toEqual({
      entries: 0,
      liters: '0.000',
      spend: '0.00',
      distance: null,
      kmPerLiter: null,
    });
  });

  it('counts container fills in the totals but not in km/L', () => {
    expect(
      summarizeFuel(fill('1000', '30'), [
        fill('1200', '20'),
        {
          odometer: null,
          liters: new Prisma.Decimal('5'),
          actualAmount: new Prisma.Decimal('50.00'),
        },
      ]),
    ).toMatchObject({
      liters: '25.000',
      distance: '200.0',
      kmPerLiter: '10.00',
    });
  });

  it('has no km/L when the readings never move', () => {
    expect(
      summarizeFuel(fill('1000', '30'), [fill('1000', '20')]),
    ).toMatchObject({ distance: '0.0', kmPerLiter: '0.00' });
  });
});
