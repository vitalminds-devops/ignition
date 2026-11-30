import { expect, it } from 'vitest';
import { previewPricePerLiter } from './price-per-liter';

it.each([
  ['1985.40', '38.250', '51.91'],
  ['100', '3', '33.33'],
  ['200', '3', '66.67'],
  ['0.01', '1', '0.01'],
  ['51.905', '1', null],
  ['10', '0', null],
  ['', '5', null],
  ['10', '1.0005', null],
])('%s ÷ %s L is %s per liter', (amount, liters, expected) => {
  expect(previewPricePerLiter(amount, liters)).toBe(expected);
});
