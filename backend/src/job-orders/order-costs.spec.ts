import { expect, it } from 'vitest';
import { Prisma } from '#src/generated/prisma/client.js';
import { materialTotal, orderCosts } from './order-costs.js';

it('rounds each line before summing the invoice amounts', () => {
  const total = materialTotal(
    new Prisma.Decimal('0.50'),
    new Prisma.Decimal('0.01'),
  );
  const costs = orderCosts(
    [{ lineTotal: total }, { lineTotal: total }],
    new Prisma.Decimal('0.11'),
  );
  expect(total.toFixed(2)).toBe('0.01');
  expect(costs.materialsCost.toFixed(2)).toBe('0.02');
  expect(costs.totalCost.toFixed(2)).toBe('0.13');
});

it('rejects totals exceeding the stored money range', () => {
  expect(() =>
    materialTotal(
      new Prisma.Decimal('2'),
      new Prisma.Decimal('9999999999999999.99'),
    ),
  ).toThrow('The order cost exceeds the supported amount.');
});
