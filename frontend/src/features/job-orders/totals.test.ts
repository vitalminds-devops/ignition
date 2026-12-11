import { expect, it } from 'vitest';
import { previewLineTotal, previewOrderTotals } from './totals';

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
