import type { JobOrder } from './api';

const money = (amount: string) => ({ amount, currency: 'PHP' as const });
/** A job order with the given status and `allowedActions`, for tests. */
export function order(
  status: JobOrder['status'],
  allowedActions: string[],
): JobOrder {
  return {
    id: 'jo-1',
    number: 'JO-2026-0007',
    status,
    serviceType: 'REPAIR',
    vehicle: {
      id: 'vehicle-1',
      plateNumber: 'NBC 1234',
      brand: 'Mitsubishi',
      model: 'L300',
    },
    mechanic: null,
    dateRequested: '2026-11-20',
    complaint: 'Brakes',
    totalCost: money('900.00'),
    submittedAt: null,
    createdAt: '2026-11-20T01:00:00.000Z',
    driver: null,
    sourceChecklistId: null,
    dateStarted: '2026-11-21',
    dateCompleted: null,
    odometer: null,
    diagnosis: null,
    workDescription: null,
    materials: [
      {
        id: 'line-1',
        lineNo: 1,
        description: 'Brake pads',
        quantity: '2.00',
        unit: 'Set',
        unitPrice: money('450.00'),
        lineTotal: money('900.00'),
        sparePart: { id: 'part-1', code: 'BRK-01', name: 'Brake pads' },
        remarks: null,
      },
    ],
    materialsCost: money('900.00'),
    otherCost: money('0.00'),
    remarks: null,
    returnNote: null,
    holdReason: null,
    cancelReason: null,
    createdBy: { id: 'user-1', name: 'Ana Reyes' },
    submittedBy: null,
    approvedBy: null,
    approvedAt: null,
    completedBy: null,
    completedAt: null,
    receiptCount: 0,
    allowedActions,
    updatedAt: '2026-11-20T01:00:00.000Z',
  };
}
