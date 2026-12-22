import { formatPersonName } from '#src/audit/audit.service.js';
import type { Prisma } from '#src/generated/prisma/client.js';
import type { ComplianceType } from '#src/generated/prisma/enums.js';
import { NOT_APPLICABLE } from '#src/vehicles/vehicle-compliance.registry.js';
import type {
  ComplianceTypeState,
  VehicleCompliance,
} from '#src/vehicles/vehicle-compliance.registry.js';
import {
  computeOverall,
  computePeriodCoverage,
  computeTypeState,
} from './compliance-status.js';
import type { Day, PeriodCoverage } from './compliance-status.js';

const documentSelect = {
  id: true,
  category: true,
  originalName: true,
  mimeType: true,
  sizeBytes: true,
  thumbnailKey: true,
} as const satisfies Prisma.FileSelect;

type DocumentRecord = Prisma.FileGetPayload<{ select: typeof documentSelect }>;

export const periodSelect = {
  id: true,
  vehicleId: true,
  type: true,
  referenceNumber: true,
  startDate: true,
  endDate: true,
  status: true,
  documentFileId: true,
  document: { select: documentSelect },
  crDocumentFileId: true,
  crDocument: { select: documentSelect },
  voidReason: true,
  voidedAt: true,
  voidedBy: {
    select: { id: true, firstName: true, middleName: true, lastName: true },
  },
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.CompliancePeriodSelect;

export type PeriodRecord = Prisma.CompliancePeriodGetPayload<{
  select: typeof periodSelect;
}>;

/** A Prisma `@db.Date` value as `YYYY-MM-DD`. */
export function toDay(date: Date): Day {
  return date.toISOString().slice(0, 10);
}

export function fromDay(day: Day): Date {
  return new Date(day + 'T00:00:00.000Z');
}

interface DatedPeriod {
  type: ComplianceType;
  startDate: Date;
  endDate: Date;
}

function stateFor(
  periods: DatedPeriod[],
  type: ComplianceType,
  today: Day,
  windowDays: number,
): ComplianceTypeState {
  return computeTypeState(
    periods
      .filter((period) => period.type === type)
      .map((period) => ({
        startDate: toDay(period.startDate),
        endDate: toDay(period.endDate),
      })),
    today,
    windowDays,
  );
}

/** BR-08 for one vehicle, from its non-voided periods; top load counts only when it applies (BR-40). */
export function vehicleCompliance(
  activePeriods: DatedPeriod[],
  context: { today: Day; windowDays: number; hasTopLoad: boolean },
): VehicleCompliance {
  const { today, windowDays, hasTopLoad } = context;
  const registration = stateFor(
    activePeriods,
    'REGISTRATION',
    today,
    windowDays,
  );
  const insurance = stateFor(activePeriods, 'INSURANCE', today, windowDays);
  const topLoad = hasTopLoad
    ? stateFor(activePeriods, 'TOP_LOAD', today, windowDays)
    : NOT_APPLICABLE;
  return {
    overall: computeOverall([
      registration.status,
      insurance.status,
      topLoad.status,
    ]),
    registration,
    insurance,
    topLoad,
  };
}

const STATE_KEYS = {
  REGISTRATION: 'registration',
  INSURANCE: 'insurance',
  TOP_LOAD: 'topLoad',
} as const satisfies Record<ComplianceType, keyof VehicleCompliance>;

export function typeState(
  compliance: VehicleCompliance,
  type: ComplianceType,
): ComplianceTypeState {
  return compliance[STATE_KEYS[type]];
}

interface DocumentView {
  id: string;
  category: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  hasThumbnail: boolean;
}

function toDocumentView({
  thumbnailKey,
  ...document
}: DocumentRecord): DocumentView {
  return { ...document, hasThumbnail: thumbnailKey !== null };
}

export interface PeriodView {
  id: string;
  vehicleId: string;
  type: ComplianceType;
  referenceNumber: string;
  startDate: Day;
  endDate: Day;
  status: PeriodRecord['status'];
  coverage: PeriodCoverage | null;
  /** The OR for registration, the policy for insurance, the document for top load. */
  document: DocumentView;
  /** The CR; null for insurance, top load, and registration periods saved before the OR and CR split. */
  crDocument: DocumentView | null;
  voidReason: string | null;
  voidedAt: Date | null;
  voidedBy: { id: string; name: string } | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toPeriodView(
  record: PeriodRecord,
  compliance: VehicleCompliance,
  today: Day,
): PeriodView {
  const state = typeState(compliance, record.type);
  const dates = {
    startDate: toDay(record.startDate),
    endDate: toDay(record.endDate),
  };
  return {
    id: record.id,
    vehicleId: record.vehicleId,
    type: record.type,
    referenceNumber: record.referenceNumber,
    ...dates,
    status: record.status,
    coverage:
      record.status === 'VOIDED'
        ? null
        : computePeriodCoverage(dates, state.status, today),
    document: toDocumentView(record.document),
    crDocument: record.crDocument && toDocumentView(record.crDocument),
    voidReason: record.voidReason,
    voidedAt: record.voidedAt,
    voidedBy: record.voidedBy && {
      id: record.voidedBy.id,
      name: formatPersonName(record.voidedBy),
    },
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

/** The audited fields; the document ids stay top-level so replaced documents can be found (BR-10). */
export function toPeriodSnapshot(record: PeriodRecord) {
  return {
    vehicleId: record.vehicleId,
    type: record.type,
    referenceNumber: record.referenceNumber,
    startDate: toDay(record.startDate),
    endDate: toDay(record.endDate),
    documentFileId: record.documentFileId,
    crDocumentFileId: record.crDocumentFileId,
    status: record.status,
    voidReason: record.voidReason,
  };
}
