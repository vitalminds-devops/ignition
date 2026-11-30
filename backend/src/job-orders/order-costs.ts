import { ApiException } from '#src/common/api-error.js';
import { Prisma } from '#src/generated/prisma/client.js';

const maxMoney = new Prisma.Decimal('9999999999999999.99');

function checkedMoney(value: Prisma.Decimal): Prisma.Decimal {
  if (value.gt(maxMoney)) {
    const message = 'The order cost exceeds the supported amount.';
    throw new ApiException(400, 'VALIDATION_FAILED', {
      message,
      details: [{ field: 'materials', message }],
    });
  }
  return value;
}

export function materialTotal(
  quantity: Prisma.Decimal,
  price: Prisma.Decimal,
): Prisma.Decimal {
  return checkedMoney(
    quantity.times(price).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
  );
}

export function orderCosts(
  lines: readonly { lineTotal: Prisma.Decimal }[],
  otherCost: Prisma.Decimal,
) {
  const materialsCost = checkedMoney(
    lines.reduce(
      (total, line) => total.plus(line.lineTotal),
      new Prisma.Decimal(0),
    ),
  );
  return {
    materialsCost,
    otherCost,
    totalCost: checkedMoney(materialsCost.plus(otherCost)),
  };
}
