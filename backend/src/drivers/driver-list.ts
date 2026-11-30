import type { Day } from '#src/compliance/compliance-status.js';
import { fromDay } from '#src/compliance/compliance-view.js';
import type { Prisma } from '#src/generated/prisma/client.js';
import { toLicenseKey } from './driver-rules.js';
import type { LicenseContext } from './driver-view.js';
import type { ListDriversQuery } from './drivers.schemas.js';

type Where = Prisma.DriverWhereInput;

const DAY_MS = 86_400_000;

function addDays(day: Day, days: number): Date {
  return new Date(fromDay(day).getTime() + days * DAY_MS);
}

// Prisma's contains doesn't escape LIKE wildcards.
function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, '\\$&');
}

function licenseStatusWhere(
  status: ListDriversQuery['licenseStatus'],
  { today, windowDays }: LicenseContext,
): Where {
  const windowEnd = addDays(today, windowDays);
  if (status === 'EXPIRED') return { licenseExpiresOn: { lt: fromDay(today) } };
  if (status === 'EXPIRING_SOON')
    return { licenseExpiresOn: { gte: fromDay(today), lte: windowEnd } };
  if (status === 'VALID') return { licenseExpiresOn: { gt: windowEnd } };
  return {};
}

function hasVehicleWhere(hasVehicle: boolean | undefined): Where {
  if (hasVehicle === undefined) return {};
  const current = { endedAt: null };
  return { assignments: hasVehicle ? { some: current } : { none: current } };
}

/** `q` matches names, and the license number only for roles that can read it. */
function searchWhere(q: string | undefined, canSearchLicense: boolean): Where {
  if (!q) return {};
  const match = { contains: escapeLike(q), mode: 'insensitive' as const };
  const licenseKey = escapeLike(toLicenseKey(q));
  return {
    OR: [
      { firstName: match },
      { lastName: match },
      ...(canSearchLicense && licenseKey
        ? [{ licenseKey: { contains: licenseKey } }]
        : []),
    ],
  };
}

export function driverListWhere(
  query: ListDriversQuery,
  context: LicenseContext,
  canSearchLicense: boolean,
): Where {
  return {
    AND: [
      query.isActive === undefined ? {} : { isActive: query.isActive },
      query.partnerId ? { partnerId: query.partnerId } : {},
      hasVehicleWhere(query.hasVehicle),
      licenseStatusWhere(query.licenseStatus, context),
      searchWhere(query.q, canSearchLicense),
    ],
  };
}

export function driverListOrder(
  sort: ListDriversQuery['sort'],
): Prisma.DriverOrderByWithRelationInput[] {
  const [field, direction] = sort.split(':') as [
    'lastName' | 'licenseExpiresOn',
    'asc' | 'desc',
  ];
  const tieBreak =
    field === 'lastName'
      ? [{ firstName: direction }]
      : [{ lastName: 'asc' as const }];
  return [{ [field]: direction }, ...tieBreak, { id: 'asc' }];
}

/** Active, non-anonymized drivers whose license is Expiring soon or Expired (BR-12). */
export function dueLicenseWhere({ today, windowDays }: LicenseContext): Where {
  return {
    isActive: true,
    anonymizedAt: null,
    licenseExpiresOn: { lte: addDays(today, windowDays) },
  };
}
