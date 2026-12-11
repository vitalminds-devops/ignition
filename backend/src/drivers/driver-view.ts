import type { AppAbility } from '#src/authz/casl-prisma.js';
import type { Day } from '#src/compliance/compliance-status.js';
import { toDay } from '#src/compliance/compliance-view.js';
import type { Prisma } from '#src/generated/prisma/client.js';
import { licenseStatus, maskLicenseNumber } from './driver-rules.js';
import type { LicenseStatus } from './driver-rules.js';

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

export const driverSelect = {
  id: true,
  firstName: true,
  middleName: true,
  lastName: true,
  birthdate: true,
  contactNumber: true,
  partner: { select: { id: true, name: true } },
  licenseNumber: true,
  licenseType: true,
  licenseIssuedOn: true,
  licenseExpiresOn: true,
  licenseFrontFileId: true,
  licenseBackFileId: true,
  licenseFront: fileSelect,
  licenseBack: fileSelect,
  isActive: true,
  anonymizedAt: true,
  user: { select: { id: true } },
  assignments: {
    where: { endedAt: null },
    select: {
      id: true,
      vehicle: {
        select: { id: true, plateNumber: true, brand: true, model: true },
      },
    },
  },
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.DriverSelect;

export type DriverRecord = Prisma.DriverGetPayload<{
  select: typeof driverSelect;
}>;

type FileRecord = NonNullable<DriverRecord['licenseFront']>;
interface FileRef extends Omit<FileRecord, 'thumbnailKey'> {
  hasThumbnail: boolean;
}

export interface DriverView {
  id: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  birthdate?: Day;
  contactNumber?: string;
  partner: { id: string; name: string } | null;
  licenseNumber: string;
  licenseType: DriverRecord['licenseType'];
  licenseIssuedOn: Day | null;
  licenseExpiresOn: Day;
  licenseStatus: LicenseStatus;
  licenseFront?: FileRef | null;
  licenseBack?: FileRef | null;
  isActive: boolean;
  currentVehicle: {
    id: string;
    plateNumber: string;
    brand: string;
    model: string;
  } | null;
  linkedUserId: string | null;
  anonymizedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface LicenseContext {
  today: Day;
  windowDays: number;
}

function toFileRef(file: FileRecord | null): FileRef | null {
  if (!file) return null;
  const { thumbnailKey, ...rest } = file;
  return { ...rest, hasThumbnail: thumbnailKey !== null };
}

/** Restricted fields: present only for roles that may read them; the license number is masked otherwise. */
function restrictedFields(
  record: DriverRecord,
  ability: AppAbility,
): Pick<
  DriverView,
  | 'birthdate'
  | 'contactNumber'
  | 'licenseNumber'
  | 'licenseFront'
  | 'licenseBack'
> {
  const canRead = (field: string) => ability.can('read', 'Driver', field);
  return {
    ...(canRead('birthdate') && { birthdate: toDay(record.birthdate) }),
    ...(canRead('contactNumber') && { contactNumber: record.contactNumber }),
    licenseNumber: canRead('licenseNumber')
      ? record.licenseNumber
      : maskLicenseNumber(record.licenseNumber),
    ...(canRead('licenseFront') && {
      licenseFront: toFileRef(record.licenseFront),
    }),
    ...(canRead('licenseBack') && {
      licenseBack: toFileRef(record.licenseBack),
    }),
  };
}

export function toDriverView(
  record: DriverRecord,
  ability: AppAbility,
  { today, windowDays }: LicenseContext,
): DriverView {
  const licenseExpiresOn = toDay(record.licenseExpiresOn);
  return {
    id: record.id,
    firstName: record.firstName,
    middleName: record.middleName,
    lastName: record.lastName,
    partner: record.partner,
    licenseType: record.licenseType,
    licenseIssuedOn: record.licenseIssuedOn
      ? toDay(record.licenseIssuedOn)
      : null,
    licenseExpiresOn,
    licenseStatus: licenseStatus(licenseExpiresOn, today, windowDays),
    ...restrictedFields(record, ability),
    isActive: record.isActive,
    currentVehicle: record.assignments.at(0)?.vehicle ?? null,
    linkedUserId: record.user?.id ?? null,
    anonymizedAt: record.anonymizedAt,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

/** The audited fields; personal ones are masked by the audit diff. */
export function toDriverSnapshot(record: DriverRecord) {
  return {
    firstName: record.firstName,
    middleName: record.middleName,
    lastName: record.lastName,
    birthdate: toDay(record.birthdate),
    contactNumber: record.contactNumber,
    partnerId: record.partner?.id ?? null,
    licenseNumber: record.licenseNumber,
    licenseType: record.licenseType,
    licenseIssuedOn: record.licenseIssuedOn
      ? toDay(record.licenseIssuedOn)
      : null,
    licenseExpiresOn: toDay(record.licenseExpiresOn),
    licenseFrontFileId: record.licenseFrontFileId,
    licenseBackFileId: record.licenseBackFileId,
    isActive: record.isActive,
    anonymizedAt: record.anonymizedAt,
  };
}
