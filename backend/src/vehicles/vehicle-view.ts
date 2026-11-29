import type { Prisma } from '#src/generated/prisma/client.js';
import { effectiveStatus } from './vehicle-status.js';
import type { VehicleStatus } from './vehicle-status.js';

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
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.VehicleSelect;

export type VehicleRecord = Prisma.VehicleGetPayload<{
  select: typeof vehicleSelect;
}>;

type NamedRef = { id: string; name: string };
type ComplianceStatus = 'COMPLIANT' | 'EXPIRING_SOON' | 'EXPIRED' | 'MISSING';
interface ComplianceState {
  status: ComplianceStatus;
  endDate: string | null;
  daysLeft: number | null;
}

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
  compliance: {
    overall: ComplianceStatus;
    registration: ComplianceState;
    insurance: ComplianceState;
  } | null;
  latestOdometer: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const MISSING: ComplianceState = {
  status: 'MISSING',
  endDate: null,
  daysLeft: null,
};

// shortcut: no compliance periods exist before T-1.7, so every Company vehicle is Missing (BR-08); T-1.7 replaces this.
function getCompliance(record: VehicleRecord): VehicleView['compliance'] {
  if (record.ownership === 'PERSONAL') return null;
  return { overall: 'MISSING', registration: MISSING, insurance: MISSING };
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

// currentDriver and latestOdometer stay null until assignments, fuel, checklists, and job orders exist.
export function toVehicleView(record: VehicleRecord): VehicleView {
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
    currentDriver: null,
    compliance: getCompliance(record),
    latestOdometer: null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

/** The audited fields: the stored values, without timestamps. */
export function toAuditSnapshot({
  createdAt: _createdAt,
  updatedAt: _updatedAt,
  ...record
}: VehicleRecord): Omit<VehicleRecord, 'createdAt' | 'updatedAt'> {
  return record;
}
