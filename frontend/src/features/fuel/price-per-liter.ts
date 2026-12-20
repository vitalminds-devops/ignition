import { FUEL_AMOUNT, FUEL_LITERS } from './schemas';

/**
 * AC-14.6 shown live: actual ÷ liters rounded half up to the centavo, in
 * integer math so typed amounts never pass through floats. Null until both
 * are valid and liters are above zero. The server's value is the record.
 */
export function previewPricePerLiter(
  actualAmount: string,
  liters: string,
): string | null {
  if (!FUEL_AMOUNT.test(actualAmount) || !FUEL_LITERS.test(liters)) return null;
  const centavos = toScaled(actualAmount, 2);
  const milliliters = toScaled(liters, 3);
  if (centavos === 0n || milliliters === 0n) return null;
  // centavos / (milliliters / 1000) = centavos per liter; ×10 more for rounding.
  const tenths = (centavos * 1000n * 10n) / milliliters;
  const rounded = (tenths + 5n) / 10n;
  const pesos = rounded / 100n;
  const cents = String(rounded % 100n).padStart(2, '0');
  return `${pesos}.${cents}`;
}

function toScaled(value: string, places: number): bigint {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole + fraction.padEnd(places, '0'));
}
