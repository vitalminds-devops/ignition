import { workDayError } from '@/lib/formatters';

export type MovementType = 'RECEIVED' | 'ISSUED' | 'RETURNED' | 'ADJUSTED';

const quantityPattern = /^-?\d{1,10}(?:\.\d{1,2})?$/;
const pricePattern = /^\d{1,16}(?:\.\d{1,2})?$/;
const STOCK_LIMIT = 999_999_999_999n;

export function stockLimitWarning(
  type: MovementType,
  current: string,
  draft: string,
): string | undefined {
  const quantity = draft.trim();
  if (type === 'ISSUED' || !quantityPattern.test(quantity)) return undefined;
  const change = hundredths(quantity);
  if (change > 0n && hundredths(current) + change > STOCK_LIMIT) {
    return 'With the displayed balance, this would exceed 9,999,999,999.99. The current balance is checked when you save.';
  }
}

function hundredths(value: string): bigint {
  const [whole, fraction = ''] = value.replace(/^-/, '').split('.');
  const amount = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  return value.startsWith('-') ? -amount : amount;
}

function unsignedStock(amount: bigint): string {
  return String(amount / 100n) + '.' + String(amount % 100n).padStart(2, '0');
}

interface MovementInput {
  sparePartId: string;
  movementDate: string;
  quantity?: string;
  unitPrice?: string;
  quantityChange?: string;
  vehicleId?: string;
  jobOrderId?: string;
  vendorId?: string;
  reason?: string;
  reference?: string;
}

export function movementBody(
  type: MovementType,
  input: MovementInput,
  current: string,
  outstanding = '0.00',
) {
  const errors: Record<string, string> = {};
  const dateError = workDayError(input.movementDate);
  if (dateError) errors.movementDate = dateError;
  const base = {
    type,
    sparePartId: input.sparePartId,
    movementDate: input.movementDate,
  };
  const reason = input.reason?.trim();
  if (reason && reason.length > 500)
    errors.reason = 'Use up to 500 characters.';

  if (type === 'ADJUSTED') {
    const change = input.quantityChange?.trim() ?? '';
    if (!quantityPattern.test(change) || hundredths(change) === 0n) {
      errors.quantityChange =
        'Enter a nonzero change with up to two decimal places.';
    } else if (hundredths(current) + hundredths(change) < 0n) {
      errors.quantityChange = 'Available stock: ' + current + '.';
    }
    if (!reason) errors.reason = 'Enter a reason.';
    return Object.keys(errors).length
      ? { errors }
      : { data: { ...base, quantityChange: change, reason } };
  }

  const quantity = input.quantity?.trim() ?? '';
  const reference = input.reference?.trim() || null;
  if (!quantityPattern.test(quantity) || hundredths(quantity) <= 0n) {
    errors.quantity =
      'Enter a positive quantity with up to two decimal places.';
  } else if (type === 'ISSUED' && hundredths(quantity) > hundredths(current)) {
    errors.quantity = 'Available stock: ' + current + '.';
  } else if (
    type === 'RETURNED' &&
    hundredths(quantity) > hundredths(outstanding)
  ) {
    errors.quantity = 'Outstanding stock: ' + outstanding + '.';
  }
  if (type !== 'RECEIVED' && !input.vehicleId)
    errors.vehicleId = 'Choose a vehicle.';
  if (reference && reference.length > 100)
    errors.reference = 'Use up to 100 characters.';
  if (type === 'RECEIVED') {
    const unitPrice = input.unitPrice?.trim() ?? '';
    if (!pricePattern.test(unitPrice))
      errors.unitPrice =
        'Enter a nonnegative price with up to two decimal places.';
    return Object.keys(errors).length
      ? { errors }
      : {
          data: {
            ...base,
            quantity,
            unitPrice,
            vendorId: input.vendorId || null,
            reference,
          },
        };
  }

  return Object.keys(errors).length
    ? { errors }
    : {
        data: {
          ...base,
          quantity,
          vehicleId: input.vehicleId,
          ...(type === 'ISSUED'
            ? {
                reference,
                ...(input.jobOrderId ? { jobOrderId: input.jobOrderId } : {}),
              }
            : { reason: reason || null }),
        },
      };
}

type VehicleRef = { id: string; plateNumber: string };

export function outstandingReturns<T extends VehicleRef>(
  rows: readonly {
    type: MovementType;
    quantityChange: string;
    vehicle: T | null;
  }[],
) {
  const totals = new Map<string, { vehicle: T; balance: bigint }>();
  for (const { type, quantityChange, vehicle } of rows) {
    if (!vehicle || (type !== 'ISSUED' && type !== 'RETURNED')) continue;
    const balance =
      (totals.get(vehicle.id)?.balance ?? 0n) - hundredths(quantityChange);
    totals.set(vehicle.id, { vehicle, balance });
  }
  return [...totals.values()]
    .filter(({ balance }) => balance > 0n)
    .sort((a, b) => a.vehicle.plateNumber.localeCompare(b.vehicle.plateNumber))
    .map(({ vehicle, balance }) => ({
      vehicle,
      quantity: unsignedStock(balance),
    }));
}
