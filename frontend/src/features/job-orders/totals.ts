const DECIMAL = /^\d+(\.\d{1,2})?$/;

function toCents(value: string): bigint {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole + fraction.padEnd(2, '0'));
}

function fromCents(cents: bigint): string {
  return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
}

/**
 * Quantity × unit price, rounded half up to the centavo like the server
 * (`materialTotal`), in integer math so typed amounts never pass through
 * floats. Null until both are valid.
 */
export function previewLineTotal(
  quantity: string,
  unitPrice: string,
): string | null {
  if (!DECIMAL.test(quantity) || !DECIMAL.test(unitPrice)) return null;
  // Both have two places, so the product has four; round back to two.
  const product = toCents(quantity) * toCents(unitPrice);
  return fromCents((product + 50n) / 100n);
}

/** Materials subtotal and total; lines that aren't valid yet count as zero. */
export function previewOrderTotals(
  lines: readonly { quantity: string; unitPrice: string }[],
  otherCost: string,
): { materialsCost: string; totalCost: string } {
  const materials = lines.reduce((sum, line) => {
    const total = previewLineTotal(line.quantity, line.unitPrice);
    return total ? sum + toCents(total) : sum;
  }, 0n);
  const other = DECIMAL.test(otherCost) ? toCents(otherCost) : 0n;
  return {
    materialsCost: fromCents(materials),
    totalCost: fromCents(materials + other),
  };
}
