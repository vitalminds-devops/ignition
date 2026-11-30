import { formatPersonName } from '#src/audit/audit.service.js';
import type { Prisma } from '#src/generated/prisma/client.js';
import { effectiveStatus } from './vehicle-status.js';
import type { VehicleStatus } from './vehicle-status.js';
import { NO_COMPLIANCE } from './vehicle-compliance.registry.js';
import type { VehicleCompliance } from './vehicle-compliance.registry.js';

const namedRef = { select: { id: true, name: true } } as const;

export const vehicleSelect = {
  id: true,
  ownership: true,
  plateNumber: true,
  brand: true,
  model: true,
  company: namedRef,
  category: namedRef,
  partner: namedRef,
  mvNumber: true,
  orNumber: true,
  hasTopLoad: true,
  ownerFirstName: true,
  ownerMiddleName: true,
  ownerLastName: true,
  ownerDepartment: namedRef,
  derivedStatus: true,
  manualStatus: true,
  manualStatusReason: true,
  manualStatusSetAt: true,
  assignments: {
    where: { endedAt: null },
    select: {
      driver: {
        select: { id: true, firstName: true, middleName: true, lastName: true },
      },
    },
  },
  // Readings never go down (AC-14.3), so the latest entry holds the highest one.
  fuelEntries: {
    orderBy: [{ purchaseDate: 'desc' }, { createdAt: 'desc' }],
    take: 1,
    select: { odometer: true },
  },
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.VehicleSelect;

export type VehicleRecord = Prisma.VehicleGetPayload<{
  select: typeof vehicleSelect;
}>;

type NamedRef = { id: string; name: string };

export interface VehicleView {
  id: string;
  ownership: VehicleRecord['ownership'];
  plateNumber: string;
  brand: string;
  model: string;
  company: NamedRef | null;
  category: NamedRef | null;
  partner: NamedRef | null;
  mvNumber: string | null;
  orNumber: string | null;
  hasTopLoad: boolean;
  owner: {
    firstName: string;
    middleName: string | null;
    lastName: string;
    department: NamedRef;
  } | null;
  status: VehicleStatus | null;
  manualStatusReason: string | null;
  currentDriver: NamedRef | null;
  compliance: VehicleCompliance | null;
  latestOdometer: string | null;
  createdAt: Date;
  updatedAt: Date;
}

function currentDriver(record: VehicleRecord): NamedRef | null {
  const driver = record.assignments.at(0)?.driver;
  return driver ? { id: driver.id, name: formatPersonName(driver) } : null;
}

function getOwner(record: VehicleRecord): VehicleView['owner'] {
  const { ownerFirstName, ownerMiddleName, ownerLastName, ownerDepartment } =
    record;
  if (!ownerFirstName || !ownerLastName || !ownerDepartment) return null;
  return {
    firstName: ownerFirstName,
    middleName: ownerMiddleName,
    lastName: ownerLastName,
    department: ownerDepartment,
  };
}

// shortcut: latestOdometer reads fuel only; checklists and job orders add their readings in M3 and M4.
export function toVehicleView(
  record: VehicleRecord,
  compliance: Map<string, VehicleCompliance>,
): VehicleView {
  return {
    id: record.id,
    ownership: record.ownership,
    plateNumber: record.plateNumber,
    brand: record.brand,
    model: record.model,
    company: record.company,
    category: record.category,
    partner: record.partner,
    mvNumber: record.mvNumber,
    orNumber: record.orNumber,
    hasTopLoad: record.hasTopLoad,
    owner: getOwner(record),
    status: effectiveStatus(record),
    manualStatusReason: record.manualStatusReason,
    currentDriver: currentDriver(record),
    compliance:
      record.ownership === 'PERSONAL'
        ? null
        : (compliance.get(record.id) ?? NO_COMPLIANCE),
    latestOdometer: record.fuelEntries.at(0)?.odometer?.toFixed(1) ?? null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

/** The audited fields: the stored values, without timestamps or the current driver. */
export function toAuditSnapshot({
  createdAt: _createdAt,
  updatedAt: _updatedAt,
  assignments: _assignments,
  fuelEntries: _fuelEntries,
  ...record
}: VehicleRecord): Omit<
  VehicleRecord,
  'createdAt' | 'updatedAt' | 'assignments' | 'fuelEntries'
> {
  return record;
}
