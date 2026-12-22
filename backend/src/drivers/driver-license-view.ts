import { formatPersonName } from '#src/audit/audit.service.js';
import type { Day } from '#src/compliance/compliance-status.js';
import { toDay } from '#src/compliance/compliance-view.js';
import type { Prisma } from '#src/generated/prisma/client.js';

const fileSelect = {
  select: {
    id: true,
    category: true,
    originalName: true,
    mimeType: true,
    sizeBytes: true,
    thumbnailKey: true,
  },
} as const;
const personSelect = {
  select: { id: true, firstName: true, middleName: true, lastName: true },
} as const;

export const driverLicenseSelect = {
  id: true,
  driverId: true,
  expiresOn: true,
  frontFileId: true,
  front: fileSelect,
  backFileId: true,
  back: fileSelect,
  createdBy: personSelect,
  voidReason: true,
  voidedAt: true,
  voidedBy: personSelect,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.DriverLicenseSelect;

export type DriverLicenseRecord = Prisma.DriverLicenseGetPayload<{
  select: typeof driverLicenseSelect;
}>;

type FileRecord = NonNullable<DriverLicenseRecord['front']>;
type PersonRecord = NonNullable<DriverLicenseRecord['createdBy']>;

interface FileRef extends Omit<FileRecord, 'thumbnailKey'> {
  hasThumbnail: boolean;
}

export interface DriverLicenseView {
  id: string;
  driverId: string;
  expiresOn: Day;
  isCurrent: boolean;
  front: FileRef | null;
  back: FileRef | null;
  createdBy: { id: string; name: string } | null;
  voidReason: string | null;
  voidedAt: Date | null;
  voidedBy: { id: string; name: string } | null;
  createdAt: Date;
  updatedAt: Date;
}

function toFileRef(file: FileRecord | null): FileRef | null {
  if (!file) return null;
  const { thumbnailKey, ...rest } = file;
  return { ...rest, hasThumbnail: thumbnailKey !== null };
}

function toPerson(person: PersonRecord | null) {
  return person && { id: person.id, name: formatPersonName(person) };
}

export function toDriverLicenseView(
  record: DriverLicenseRecord,
  currentId: string | undefined,
): DriverLicenseView {
  return {
    id: record.id,
    driverId: record.driverId,
    expiresOn: toDay(record.expiresOn),
    isCurrent: record.id === currentId,
    front: toFileRef(record.front),
    back: toFileRef(record.back),
    createdBy: toPerson(record.createdBy),
    voidReason: record.voidReason,
    voidedAt: record.voidedAt,
    voidedBy: toPerson(record.voidedBy),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

/** The audited fields; file ids stay readable so replaced images remain referenced (AC-47.4). */
export function toDriverLicenseSnapshot(record: DriverLicenseRecord) {
  return {
    driverId: record.driverId,
    expiresOn: toDay(record.expiresOn),
    frontFileId: record.frontFileId,
    backFileId: record.backFileId,
    voidReason: record.voidReason,
    voidedAt: record.voidedAt,
  };
}
