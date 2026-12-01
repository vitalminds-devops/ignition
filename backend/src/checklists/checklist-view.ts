import { formatPersonName } from '#src/audit/audit.service.js';
import type { Prisma } from '#src/generated/prisma/client.js';
import type { InspectionResult } from '#src/generated/prisma/enums.js';
import { INSPECTION_ITEMS } from './checklists.schemas.js';
import type { Inspection } from './checklists.schemas.js';

export const OVERDUE_AFTER_MS = 24 * 60 * 60 * 1000;
const namedRef = { select: { id: true, name: true } } as const;
const personSelect = {
  select: { id: true, firstName: true, middleName: true, lastName: true },
} as const;
const photoSelect = {
  select: {
    id: true,
    category: true,
    originalName: true,
    mimeType: true,
    sizeBytes: true,
    thumbnailKey: true,
  },
} as const;
const inspectionSelect = Object.fromEntries(
  INSPECTION_ITEMS.map((item) => [item, true]),
) as Record<keyof Inspection, true>;

export const checklistSummarySelect = {
  id: true,
  vehicle: {
    select: { id: true, plateNumber: true, brand: true, model: true },
  },
  driverId: true,
  driver: personSelect,
  startedAt: true,
  status: true,
  hasIssues: true,
  originSite: namedRef,
  destinationSite: namedRef,
  odometerIn: true,
  odometerOut: true,
  distance: true,
} as const satisfies Prisma.ChecklistSelect;

export const checklistSelect = {
  ...checklistSummarySelect,
  ...inspectionSelect,
  odometerInPhoto: photoSelect,
  odometerOutPhoto: photoSelect,
  completedAt: true,
  toolLines: {
    select: {
      lineNo: true,
      name: true,
      quantity: true,
      condition: true,
      notes: true,
    },
    orderBy: { lineNo: 'asc' },
  },
  remarks: true,
  comments: true,
  createdBy: personSelect,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.ChecklistSelect;

type SummaryRecord = Prisma.ChecklistGetPayload<{
  select: typeof checklistSummarySelect;
}>;
export type ChecklistRecord = Prisma.ChecklistGetPayload<{
  select: typeof checklistSelect;
}>;
type PhotoRecord = NonNullable<ChecklistRecord['odometerOutPhoto']>;
type Person = SummaryRecord['driver'];

export interface ChecklistSummary {
  id: string;
  vehicle: SummaryRecord['vehicle'];
  driver: { id: string; name: string };
  startedAt: Date;
  status: SummaryRecord['status'];
  isOverdue: boolean;
  hasIssues: boolean;
  origin: { id: string; name: string };
  destination: { id: string; name: string };
  odometerIn: string;
  odometerOut: string | null;
  distance: string | null;
}

export interface ChecklistView extends ChecklistSummary {
  odometerInPhoto: PhotoRef;
  odometerOutPhoto: PhotoRef | null;
  completedAt: Date | null;
  inspection: Inspection;
  tools: ChecklistRecord['toolLines'];
  remarks: string;
  comments: string | null;
  createdBy: { id: string; name: string };
  jobOrderIds: string[];
  allowedActions: 'update'[];
  createdAt: Date;
  updatedAt: Date;
}

interface PhotoRef extends Omit<PhotoRecord, 'thumbnailKey'> {
  hasThumbnail: boolean;
}

/** AC-29.1: any item marked Bad or For repair flags the checklist. */
export function hasIssues(inspection: Inspection): boolean {
  return Object.values(inspection).some(
    (result: InspectionResult) => result !== 'GOOD',
  );
}

/** Open for more than 24 hours since the trip started. */
export function isOverdue(
  { status, startedAt }: { status: string; startedAt: Date },
  now: Date,
): boolean {
  return (
    status === 'OPEN' && now.getTime() - startedAt.getTime() > OVERDUE_AFTER_MS
  );
}

function toPersonRef(person: Person): { id: string; name: string } {
  return { id: person.id, name: formatPersonName(person) };
}

function toPhotoRef({ thumbnailKey, ...photo }: PhotoRecord): PhotoRef {
  return { ...photo, hasThumbnail: thumbnailKey !== null };
}

export function toChecklistSummary(
  record: SummaryRecord,
  now: Date,
): ChecklistSummary {
  return {
    id: record.id,
    vehicle: record.vehicle,
    driver: toPersonRef(record.driver),
    startedAt: record.startedAt,
    status: record.status,
    isOverdue: isOverdue(record, now),
    hasIssues: record.hasIssues,
    origin: record.originSite,
    destination: record.destinationSite,
    odometerIn: record.odometerIn.toFixed(1),
    odometerOut: record.odometerOut?.toFixed(1) ?? null,
    distance: record.distance?.toFixed(1) ?? null,
  };
}

export function toChecklistView(
  record: ChecklistRecord,
  context: { now: Date; jobOrderIds: string[]; canUpdate: boolean },
): ChecklistView {
  return {
    ...toChecklistSummary(record, context.now),
    odometerInPhoto: toPhotoRef(record.odometerInPhoto),
    odometerOutPhoto: record.odometerOutPhoto
      ? toPhotoRef(record.odometerOutPhoto)
      : null,
    completedAt: record.completedAt,
    inspection: Object.fromEntries(
      INSPECTION_ITEMS.map((item) => [item, record[item]]),
    ) as Inspection,
    tools: record.toolLines,
    remarks: record.remarks,
    comments: record.comments,
    createdBy: toPersonRef(record.createdBy),
    jobOrderIds: context.jobOrderIds,
    allowedActions: context.canUpdate ? ['update'] : [],
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

/** The audited fields; T-4.3's corrections diff two of these (AC-30.1). */
export function toChecklistSnapshot(record: ChecklistRecord) {
  return {
    vehicleId: record.vehicle.id,
    driverId: record.driverId,
    startedAt: record.startedAt,
    originSiteId: record.originSite.id,
    destinationSiteId: record.destinationSite.id,
    status: record.status,
    odometerIn: record.odometerIn.toFixed(1),
    odometerInPhotoId: record.odometerInPhoto.id,
    odometerOut: record.odometerOut?.toFixed(1) ?? null,
    odometerOutPhotoId: record.odometerOutPhoto?.id ?? null,
    ...Object.fromEntries(INSPECTION_ITEMS.map((item) => [item, record[item]])),
    tools: record.toolLines.map((tool) => ({ ...tool })),
    remarks: record.remarks,
    comments: record.comments,
  };
}
