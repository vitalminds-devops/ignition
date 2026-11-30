import { formatPersonName } from '#src/audit/audit.service.js';
import type { Prisma } from '#src/generated/prisma/client.js';

const personSelect = {
  select: { id: true, firstName: true, middleName: true, lastName: true },
} as const;

export const assignmentSelect = {
  id: true,
  driverId: true,
  vehicleId: true,
  driver: personSelect,
  vehicle: {
    select: { id: true, plateNumber: true, brand: true, model: true },
  },
  startedAt: true,
  startedBy: personSelect,
  endedAt: true,
  endedBy: personSelect,
  endReason: true,
} as const satisfies Prisma.AssignmentSelect;

export type AssignmentRecord = Prisma.AssignmentGetPayload<{
  select: typeof assignmentSelect;
}>;

type PersonRef = { id: string; name: string };

export interface AssignmentView {
  id: string;
  driver: PersonRef;
  vehicle: AssignmentRecord['vehicle'];
  startedAt: Date;
  startedBy: PersonRef;
  endedAt: Date | null;
  endedBy: PersonRef | null;
  endReason: string | null;
}

function toPersonRef(person: AssignmentRecord['driver']): PersonRef {
  return { id: person.id, name: formatPersonName(person) };
}

export function toAssignmentView(record: AssignmentRecord): AssignmentView {
  return {
    id: record.id,
    driver: toPersonRef(record.driver),
    vehicle: record.vehicle,
    startedAt: record.startedAt,
    startedBy: toPersonRef(record.startedBy),
    endedAt: record.endedAt,
    endedBy: record.endedBy && toPersonRef(record.endedBy),
    endReason: record.endReason,
  };
}

/** The audited fields: ids and times only, no names (personal data). */
export function toAssignmentSnapshot(record: AssignmentRecord) {
  return {
    driverId: record.driverId,
    vehicleId: record.vehicleId,
    startedAt: record.startedAt,
    endedAt: record.endedAt,
    endReason: record.endReason,
  };
}
