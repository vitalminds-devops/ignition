import { formatPersonName } from '#src/audit/audit.service.js';
import type { Day } from '#src/compliance/compliance-status.js';
import { toDay } from '#src/compliance/compliance-view.js';
import type { Prisma } from '#src/generated/prisma/client.js';

const personSelect = {
  select: { id: true, firstName: true, middleName: true, lastName: true },
} as const;

export const carWashSelect = {
  id: true,
  vehicle: {
    select: { id: true, plateNumber: true, brand: true, model: true },
  },
  driverId: true,
  driver: personSelect,
  washDate: true,
  location: true,
  notes: true,
  photo: {
    select: {
      id: true,
      category: true,
      originalName: true,
      mimeType: true,
      sizeBytes: true,
      thumbnailKey: true,
    },
  },
  createdBy: personSelect,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.CarWashSelect;

export type CarWashRecord = Prisma.CarWashGetPayload<{
  select: typeof carWashSelect;
}>;
type Person = CarWashRecord['driver'];
type PhotoRecord = CarWashRecord['photo'];

export interface CarWashView {
  id: string;
  vehicle: CarWashRecord['vehicle'];
  driver: { id: string; name: string };
  washDate: Day;
  location: string;
  notes: string | null;
  photo: Omit<PhotoRecord, 'thumbnailKey'> & { hasThumbnail: boolean };
  createdBy: { id: string; name: string };
  createdAt: Date;
  updatedAt: Date;
}

function toPersonRef(person: Person): { id: string; name: string } {
  return { id: person.id, name: formatPersonName(person) };
}

export function toCarWashView(record: CarWashRecord): CarWashView {
  const { thumbnailKey, ...photo } = record.photo;
  return {
    id: record.id,
    vehicle: record.vehicle,
    driver: toPersonRef(record.driver),
    washDate: toDay(record.washDate),
    location: record.location,
    notes: record.notes,
    photo: { ...photo, hasThumbnail: thumbnailKey !== null },
    createdBy: toPersonRef(record.createdBy),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

/** The audited fields (BR-30). */
export function toCarWashSnapshot(record: CarWashRecord) {
  return {
    vehicleId: record.vehicle.id,
    driverId: record.driverId,
    washDate: toDay(record.washDate),
    location: record.location,
    notes: record.notes,
    photoFileId: record.photo.id,
  };
}
