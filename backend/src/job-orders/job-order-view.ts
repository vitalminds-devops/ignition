import { formatPersonName } from '#src/audit/audit.service.js';
import { toDay } from '#src/compliance/compliance-view.js';
import type { Prisma } from '#src/generated/prisma/client.js';
import type { AppAbility } from '#src/authz/casl-prisma.js';
import { allowedOrderActions } from './job-order-transitions.js';

const personSelect = {
  id: true,
  firstName: true,
  middleName: true,
  lastName: true,
} as const;
export const listInclude = {
  vehicle: {
    select: { id: true, plateNumber: true, brand: true, model: true },
  },
  mechanic: { select: personSelect },
} as const;
export const detailInclude = {
  ...listInclude,
  _count: { select: { receipts: true } },
  driver: { select: personSelect },
  createdBy: { select: personSelect },
  submittedBy: { select: personSelect },
  approvedBy: { select: personSelect },
  completedBy: { select: personSelect },
  materials: {
    include: { sparePart: { select: { id: true, code: true, name: true } } },
    orderBy: { lineNo: 'asc' },
  },
} as const satisfies Prisma.JobOrderInclude;

type ListOrder = Prisma.JobOrderGetPayload<{ include: typeof listInclude }>;
export type DetailOrder = Prisma.JobOrderGetPayload<{
  include: typeof detailInclude;
}>;

function toMoney(amount: Prisma.Decimal) {
  return { amount: amount.toFixed(2), currency: 'PHP' as const };
}

function person(record: DetailOrder['submittedBy']) {
  return record ? { id: record.id, name: formatPersonName(record) } : null;
}

export function listView(order: ListOrder) {
  return {
    id: order.id,
    number: order.number,
    status: order.status,
    serviceType: order.serviceType,
    vehicle: order.vehicle,
    mechanic: person(order.mechanic),
    dateRequested: toDay(order.dateRequested),
    complaint: order.complaint,
    totalCost: toMoney(order.totalCost),
    submittedAt: order.submittedAt?.toISOString() ?? null,
    createdAt: order.createdAt.toISOString(),
  };
}

export function detailView(order: DetailOrder, ability?: AppAbility) {
  return {
    ...listView(order),
    driver: person(order.driver),
    sourceChecklistId: order.sourceChecklistId,
    dateStarted: order.dateStarted ? toDay(order.dateStarted) : null,
    dateCompleted: order.dateCompleted ? toDay(order.dateCompleted) : null,
    odometer: order.odometer?.toFixed(1) ?? null,
    diagnosis: order.diagnosis,
    workDescription: order.workDescription,
    materials: order.materials.map((line) => ({
      id: line.id,
      lineNo: line.lineNo,
      description: line.description,
      quantity: line.quantity.toFixed(2),
      unit: line.unit,
      unitPrice: toMoney(line.unitPrice),
      lineTotal: toMoney(line.lineTotal),
      sparePart: line.sparePart,
      remarks: line.remarks,
    })),
    materialsCost: toMoney(order.materialsCost),
    otherCost: toMoney(order.otherCost),
    remarks: order.remarks,
    returnNote: order.returnNote,
    holdReason: order.holdReason,
    cancelReason: order.cancelReason,
    createdBy: {
      id: order.createdBy.id,
      name: formatPersonName(order.createdBy),
    },
    submittedBy: person(order.submittedBy),
    approvedBy: person(order.approvedBy),
    approvedAt: order.approvedAt?.toISOString() ?? null,
    completedBy: person(order.completedBy),
    completedAt: order.completedAt?.toISOString() ?? null,
    receiptCount: order._count.receipts,
    allowedActions: allowedOrderActions(order, ability),
    updatedAt: order.updatedAt.toISOString(),
  };
}
