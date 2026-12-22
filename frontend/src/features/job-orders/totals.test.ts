import { expect, it } from 'vitest';
import type { SparePart } from '@/features/spare-parts/api';
import { order as orderFixture } from './test-fixtures';
import {
  orderCostIssue,
  previewLineTotal,
  previewOrderTotals,
  pricedMaterials,
} from './totals';

it('rounds a line total half up to the centavo like the server', () => {
  expect(previewLineTotal('0.33', '0.33')).toBe('0.11');
  expect(previewLineTotal('1.5', '0.25')).toBe('0.38');
  expect(previewLineTotal('3', '1250.5')).toBe('3751.50');
});

it('returns null for a line that is not a valid decimal yet', () => {
  expect(previewLineTotal('', '10')).toBeNull();
  expect(previewLineTotal('1.234', '10')).toBeNull();
});

it('adds valid lines and the other cost without floating-point drift', () => {
  expect(
    previewOrderTotals(
      [
        { quantity: '3', unitPrice: '0.10' },
        { quantity: '1', unitPrice: '0.20' },
        { quantity: 'x', unitPrice: '99' },
      ],
      '1000.05',
    ),
  ).toEqual({ materialsCost: '0.50', totalCost: '1000.55' });
});

it('treats an empty other cost as zero', () => {
  expect(previewOrderTotals([], '')).toEqual({
    materialsCost: '0.00',
    totalCost: '0.00',
  });
});

it('uses linked snapshots in stored order before the current part price and entered fallback', () => {
  const savedLine = orderFixture('DRAFT', []).materials[0];
  const money = (amount: string) => ({ amount, currency: 'PHP' as const });
  const part: SparePart = {
    id: 'linked',
    code: 'PART-1',
    name: 'Part',
    unit: 'PIECES',
    source: 'PURCHASED',
    condition: 'NEW',
    minimumStock: '0.00',
    currentStock: '1.00',
    isLowStock: false,
    lastUnitPrice: money('3.00'),
    defaultVendor: null,
    remarks: null,
    isActive: true,
  };
  const ref = { id: part.id, code: part.code, name: part.name };
  const saved = [
    { ...savedLine, sparePart: ref, unitPrice: money('1.00') },
    { ...savedLine, lineNo: 2, sparePart: ref, unitPrice: money('2.00') },
  ];
  const input = {
    sparePartId: part.id,
    description: 'Part',
    quantity: '1.50',
    unit: 'Pieces',
    unitPrice: '4.01',
    remarks: '',
  };
  const lines = pricedMaterials(
    [input, input, input, { ...input, sparePartId: '' }],
    saved,
    [part],
  );
  expect(
    lines.map(({ unitPrice, dependsOnPartPrice }) => [
      unitPrice,
      dependsOnPartPrice,
    ]),
  ).toEqual([
    ['1.00', false],
    ['2.00', false],
    ['3.00', true],
    ['4.01', false],
  ]);
  expect(previewOrderTotals(lines, '0.00')).toEqual({
    materialsCost: '15.02',
    totalCost: '15.02',
  });
});

it('accepts the exact maximum and identifies line, subtotal, and order overflow separately', () => {
  const limit = '9999999999999999.99';
  const line = (
    quantity: string,
    unitPrice: string,
    dependsOnPartPrice = false,
  ) => ({
    quantity,
    unitPrice,
    dependsOnPartPrice,
  });
  const maximum = line('1', limit);
  expect(previewOrderTotals([maximum], '0.00')).toEqual({
    materialsCost: limit,
    totalCost: limit,
  });
  expect(orderCostIssue([maximum], '0.00').error).toBeUndefined();
  expect(
    orderCostIssue([line('2', '5000000000000000.00')], '0.00').error,
  ).toMatch(/^Line 1 exceeds/);
  expect(orderCostIssue([maximum, line('1', '0.01')], '0.00').error).toMatch(
    /^Materials cost exceeds/,
  );
  expect(orderCostIssue([maximum], '0.01').error).toMatch(
    /^Order total exceeds/,
  );
  expect(
    orderCostIssue([line('2', '5000000000000000.00', true)], '0.00'),
  ).toEqual({
    error: undefined,
    warning: expect.stringContaining(
      'The current part price is checked when you save.',
    ),
  });
});
