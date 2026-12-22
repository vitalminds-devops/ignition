import type { VehicleCompliance } from '#src/vehicles/vehicle-compliance.registry.js';
import { typeState } from './compliance-view.js';
import type { ListComplianceQuery } from './compliance.schemas.js';

interface Row extends VehicleCompliance {
  vehicle: { plateNumber: string };
}

// Most urgent first: Expired, then Missing, then Expiring soon, then Compliant.
const URGENCY = {
  EXPIRED: 0,
  MISSING: 1,
  EXPIRING_SOON: 2,
  COMPLIANT: 3,
} as const;

export function matchesFilters(row: Row, query: ListComplianceQuery): boolean {
  if (query.overall && row.overall !== query.overall) return false;
  if (!query.type || !query.status) return true;
  return typeState(row, query.type).status === query.status;
}

function fewestDaysLeft(row: Row): number {
  const applicable = [row.registration, row.insurance, row.topLoad].filter(
    ({ status }) => status !== 'NOT_APPLICABLE',
  );
  return Math.min(
    ...applicable.map(({ daysLeft }) => daysLeft ?? Number.NEGATIVE_INFINITY),
  );
}

export function compareUrgency(
  a: Row,
  b: Row,
  sort: ListComplianceQuery['sort'],
): number {
  const [field, direction] = sort.split(':');
  const sign = direction === 'desc' ? -1 : 1;
  if (field === 'plateNumber')
    return sign * a.vehicle.plateNumber.localeCompare(b.vehicle.plateNumber);
  const byUrgency = URGENCY[a.overall] - URGENCY[b.overall];
  if (byUrgency) return sign * byUrgency;
  const byDays = fewestDaysLeft(a) - fewestDaysLeft(b);
  if (byDays) return sign * byDays;
  return a.vehicle.plateNumber.localeCompare(b.vehicle.plateNumber);
}
