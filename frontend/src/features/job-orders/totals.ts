import type { SparePart } from '@/features/spare-parts/api';
import type { JobOrderMaterial } from './api';
import { MATERIAL_MONEY, MATERIAL_QUANTITY } from './schemas';
import type { MaterialLineValues } from './schemas';

const MAX_CENTS = 999_999_999_999_999_999n;
const LIMIT = '₱9,999,999,999,999,999.99';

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
  if (
    !MATERIAL_QUANTITY.test(quantity) ||
    !/[1-9]/.test(quantity) ||
    !MATERIAL_MONEY.test(unitPrice)
  )
    return null;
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
  const other = MATERIAL_MONEY.test(otherCost) ? toCents(otherCost) : 0n;
  return {
    materialsCost: fromCents(materials),
    totalCost: fromCents(materials + other),
  };
}

export function pricedMaterials(
  lines: readonly MaterialLineValues[],
  saved: readonly JobOrderMaterial[] = [],
  parts: readonly SparePart[] = [],
) {
  const byId = new Map(parts.map((part) => [part.id, part]));
  const snapshots = new Map<string, JobOrderMaterial[]>();
  for (const line of saved) {
    if (!line.sparePart) continue;
    const previous = snapshots.get(line.sparePart.id) ?? [];
    previous.push(line);
    snapshots.set(line.sparePart.id, previous);
  }
  return lines.map((line) => {
    const snapshot = snapshots.get(line.sparePartId)?.shift();
    return {
      quantity: line.quantity.trim(),
      unitPrice:
        snapshot?.unitPrice.amount ??
        byId.get(line.sparePartId)?.lastUnitPrice?.amount ??
        line.unitPrice.trim(),
      dependsOnPartPrice: !!line.sparePartId && !snapshot,
    };
  });
}

export function orderCostIssue(
  lines: ReturnType<typeof pricedMaterials>,
  otherCost: string,
) {
  function overLimit(includeDynamicPrices: boolean): string | undefined {
    const included = lines.filter(
      (line) => includeDynamicPrices || !line.dependsOnPartPrice,
    );
    const line = lines.findIndex((line) => {
      if (line.dependsOnPartPrice && !includeDynamicPrices) return false;
      const total = previewLineTotal(line.quantity, line.unitPrice);
      return total !== null && toCents(total) > MAX_CENTS;
    });
    if (line !== -1) return `Line ${line + 1} exceeds ${LIMIT}.`;
    const totals = previewOrderTotals(included, otherCost.trim());
    if (toCents(totals.materialsCost) > MAX_CENTS)
      return `Materials cost exceeds ${LIMIT}.`;
    if (toCents(totals.totalCost) > MAX_CENTS)
      return `Order total exceeds ${LIMIT}.`;
  }
  const error = overLimit(false);
  const preview = error ? undefined : overLimit(true);
  return {
    error,
    warning:
      preview && `${preview} The current part price is checked when you save.`,
  };
}
