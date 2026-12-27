import type { Prisma } from '#src/generated/prisma/client.js';
import { ManualVehicleStatus } from '#src/generated/prisma/enums.js';
import { toPlateKey } from './vehicle-status.js';
import type { ListVehiclesQuery } from './vehicles.schemas.js';

type Where = Prisma.VehicleWhereInput;
type Order = Prisma.VehicleOrderByWithRelationInput;

const manualStatuses: readonly string[] = Object.values(ManualVehicleStatus);
const notDisposed: Where = {
  OR: [{ manualStatus: null }, { manualStatus: { not: 'DISPOSED' } }],
};

/** `status` is the effective one: a manual status wins over the derived one (BR-07). */
function statusWhere(status: ListVehiclesQuery['status']): Where {
  if (!status) return {};
  if (manualStatuses.includes(status))
    return { manualStatus: status as ManualVehicleStatus };
  return {
    manualStatus: null,
    derivedStatus: status as Exclude<typeof status, ManualVehicleStatus>,
  };
}

// Prisma's contains doesn't escape LIKE wildcards.
function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, '\\$&');
}

export function searchWhere(q?: string): Where {
  if (!q) return {};
  const text = escapeLike(q);
  const match = { contains: text, mode: 'insensitive' as const };
  const plateKey = escapeLike(toPlateKey(q));
  return {
    OR: [
      { brand: match },
      { model: match },
      ...(plateKey ? [{ plateKey: { contains: plateKey } }] : []),
    ],
  };
}

function disposedWhere(isDisposed?: boolean): Where {
  if (isDisposed === undefined) return {};
  return isDisposed ? { manualStatus: 'DISPOSED' } : notDisposed;
}

export function vehicleListWhere(query: ListVehiclesQuery): Where {
  // The compliance page and the dashboard counts leave Disposed out (AC-38.2).
  const isDisposed =
    query.isDisposed ?? (query.compliance && !query.status ? false : undefined);
  return {
    AND: [
      {
        ownership: query.ownership,
        categoryId: query.categoryId,
        companyId: query.companyId,
        partnerId: query.partnerId,
      },
      statusWhere(query.status),
      disposedWhere(isDisposed),
      searchWhere(query.q),
    ],
  };
}

export function vehicleListOrder(sort: ListVehiclesQuery['sort']): Order[] {
  const [field, direction] = sort.split(':') as [string, 'asc' | 'desc'];
  const primary: Order[] =
    field === 'status'
      ? [
          { manualStatus: { sort: direction, nulls: 'first' } },
          { derivedStatus: direction },
        ]
      : field === 'plateNumber'
        ? [{ plateKey: direction }]
        : [{ [field]: direction }];
  return [...primary, { plateKey: 'asc' }, { id: 'asc' }];
}
