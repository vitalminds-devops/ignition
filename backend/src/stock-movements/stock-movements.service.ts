import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { findPage } from '#src/common/pagination.js';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { AuditService, formatPersonName } from '#src/audit/audit.service.js';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import { ApiException } from '#src/common/api-error.js';
import { CLOCK } from '#src/common/clock.js';
import type { Clock } from '#src/common/clock.js';
import { assertWorkDay } from '#src/common/field-error.js';
import { manilaDate } from '#src/compliance/compliance-status.js';
import { Prisma, PrismaClient } from '#src/generated/prisma/client.js';
import type {
  MovementCreate,
  MovementList,
} from './stock-movements.schemas.js';

const include = {
  jobOrder: { select: { id: true, number: true } },
  sparePart: { select: { id: true, code: true, name: true } },
  vendor: { select: { id: true, name: true } },
  vehicle: {
    select: { id: true, plateNumber: true, brand: true, model: true },
  },
  createdBy: {
    select: { id: true, firstName: true, middleName: true, lastName: true },
  },
} as const;
type Movement = Prisma.StockMovementGetPayload<{ include: typeof include }>;
const zero = new Prisma.Decimal(0);
const maxStock = new Prisma.Decimal('9999999999.99');

export interface JobOrderIssueLine {
  sparePartId: string;
  quantity: Prisma.Decimal;
  vehicleId: string;
  jobOrderId: string;
  movementDate: Date;
  createdById: string;
}

function view(record: Movement) {
  return {
    id: record.id,
    sparePart: record.sparePart,
    type: record.type,
    quantityChange: record.quantityChange.toFixed(2),
    stockAfter: record.stockAfter.toFixed(2),
    movementDate: record.movementDate.toISOString().slice(0, 10),
    unitPrice: record.unitPrice
      ? { amount: record.unitPrice.toFixed(2), currency: 'PHP' }
      : null,
    vendor: record.vendor,
    vehicle: record.vehicle,
    jobOrder: record.jobOrder,
    reference: record.reference,
    reason: record.reason,
    createdBy: {
      id: record.createdBy.id,
      name: formatPersonName(record.createdBy),
    },
    createdAt: record.createdAt.toISOString(),
  };
}

function audited(record: Movement): AuditedResult<ReturnType<typeof view>> {
  return {
    value: view(record),
    audit: {
      entityType: 'StockMovement',
      entityId: record.id,
      actorId: record.createdById,
      after: {
        sparePartId: record.sparePartId,
        vehicleId: record.vehicleId,
        vendorId: record.vendorId,
        jobOrderId: record.jobOrderId,
        type: record.type,
        quantityChange: record.quantityChange.toFixed(2),
        stockAfter: record.stockAfter.toFixed(2),
        movementDate: record.movementDate,
        unitPrice: record.unitPrice?.toFixed(2),
        reason: record.reason,
        reference: record.reference,
      },
    },
  };
}

/**
 * What a job order still holds of a part it was issued by hand. A return names
 * only the vehicle, so it takes back that vehicle's latest issues first.
 */
async function issuedByHand(
  tx: Prisma.TransactionClient,
  sparePartId: string,
  jobOrderId: string,
): Promise<Prisma.Decimal> {
  const movements = await tx.stockMovement.findMany({
    where: {
      sparePartId,
      type: { in: ['ISSUED', 'RETURNED'] },
      vehicle: { stockMovements: { some: { sparePartId, jobOrderId } } },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { quantityChange: true, vehicleId: true, jobOrderId: true },
  });
  const issues: {
    vehicleId: string | null;
    jobOrderId: string | null;
    held: Prisma.Decimal;
  }[] = [];
  for (const { quantityChange, ...movement } of movements) {
    if (quantityChange.isNegative()) {
      issues.push({ ...movement, held: quantityChange.negated() });
      continue;
    }
    let returned = quantityChange;
    for (const issue of issues.toReversed()) {
      if (issue.vehicleId !== movement.vehicleId) continue;
      const taken = Prisma.Decimal.min(issue.held, returned);
      issue.held = issue.held.minus(taken);
      returned = returned.minus(taken);
    }
  }
  return issues
    .filter((issue) => issue.jobOrderId === jobOrderId)
    .reduce((total, { held }) => total.plus(held), zero);
}

@Injectable()
export class StockMovementsService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly cls: ClsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async list({
    sparePartId,
    vehicleId,
    jobOrderId,
    type,
    from,
    to,
    sort,
    page,
    pageSize,
  }: MovementList) {
    const where: Prisma.StockMovementWhereInput = {
      sparePartId,
      vehicleId,
      jobOrderId,
      type,
      movementDate:
        from || to
          ? { gte: from && new Date(from), lte: to && new Date(to) }
          : undefined,
    };
    const [field, direction] = sort.split(':') as [
      'movementDate' | 'createdAt',
      'asc' | 'desc',
    ];
    const [rows, totalItems] = await Promise.all([
      findPage(page, pageSize, (offset) =>
        this.prisma.stockMovement.findMany({
          where,
          include,
          orderBy: [{ [field]: direction }, { id: 'desc' }],
          skip: offset,
          take: pageSize,
        }),
      ),
      this.prisma.stockMovement.count({ where }),
    ]);
    return {
      items: rows.map(view),
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / pageSize),
      },
    };
  }

  async create(input: MovementCreate) {
    assertWorkDay(input.movementDate, manilaDate(this.clock()), 'movementDate');
    const tx = this.audit.getTransaction();
    if (input.type === 'ISSUED' && input.jobOrderId) {
      await tx.$queryRaw`SELECT id FROM job_orders WHERE id = ${input.jobOrderId}::uuid FOR UPDATE`;
      const order = await tx.jobOrder.findUnique({
        where: { id: input.jobOrderId },
        select: { status: true, vehicleId: true },
      });
      if (!order) throw new NotFoundException('Job order not found.');
      if (
        order.vehicleId !== input.vehicleId ||
        order.status === 'COMPLETED' ||
        order.status === 'CANCELLED'
      ) {
        const message = 'Choose an open job order for this vehicle.';
        throw new ApiException(422, 'INACTIVE_REFERENCE', {
          message,
          details: [{ field: 'jobOrderId', message }],
        });
      }
    }
    if ('vehicleId' in input)
      // Before the part, as job order completion does, so they can't deadlock. Also makes
      // disposing wait for an issue, and an issue wait for a disposal.
      await tx.$queryRaw`SELECT id FROM vehicles WHERE id = ${input.vehicleId}::uuid FOR SHARE`;
    if (input.type === 'ISSUED') {
      const vehicle = await tx.vehicle.findUnique({
        where: { id: input.vehicleId },
        select: { manualStatus: true },
      });
      if (vehicle?.manualStatus === 'DISPOSED') {
        const message = 'This vehicle is Disposed. Choose another vehicle.';
        throw new ApiException(422, 'VEHICLE_DISPOSED', {
          message,
          details: [{ field: 'vehicleId', message }],
        });
      }
    }
    const user = this.cls.get<AuthSession>(REQUEST_SESSION).user;
    const change = new Prisma.Decimal(
      input.type === 'ADJUSTED' ? input.quantityChange : input.quantity,
    );
    const movement = await this.record(tx, {
      sparePartId: input.sparePartId,
      type: input.type,
      quantityChange: input.type === 'ISSUED' ? change.negated() : change,
      movementDate: new Date(input.movementDate),
      createdById: user.id,
      vehicleId: 'vehicleId' in input ? input.vehicleId : undefined,
      jobOrderId: 'jobOrderId' in input ? input.jobOrderId : undefined,
      vendorId: 'vendorId' in input ? input.vendorId : undefined,
      unitPrice: 'unitPrice' in input ? input.unitPrice : undefined,
      reference: 'reference' in input ? input.reference : undefined,
      reason: 'reason' in input ? input.reason : undefined,
    });
    return audited(movement);
  }

  /**
   * BR-22: issues what a completed job order still needs of each part, after
   * what was already issued to it by hand.
   */
  async issueForJobOrder(
    lines: JobOrderIssueLine[],
    tx: Prisma.TransactionClient,
  ) {
    const totals = new Map<string, Prisma.Decimal>();
    const ordered = [...lines].sort((a, b) =>
      a.sparePartId.localeCompare(b.sparePartId),
    );
    for (const line of ordered) {
      if (!line.quantity.gt(zero) || line.quantity.decimalPlaces() > 2) {
        throw new ApiException(400, 'VALIDATION_FAILED', {
          message:
            'Issue quantity must be positive with at most two decimal places.',
        });
      }
      totals.set(
        line.sparePartId,
        (totals.get(line.sparePartId) ?? zero).plus(line.quantity),
      );
    }
    const shortages = [];
    for (const [id, required] of totals) {
      await tx.$queryRaw`SELECT id FROM spare_parts WHERE id = ${id}::uuid FOR UPDATE`;
      const part = await tx.sparePart.findUnique({ where: { id } });
      if (!part) throw new NotFoundException();
      const issued = await issuedByHand(tx, id, ordered[0].jobOrderId);
      const quantity = Prisma.Decimal.max(required.minus(issued), zero);
      totals.set(id, quantity);
      if (quantity.gt(part.currentStock))
        shortages.push({
          field: 'materials',
          message:
            part.code +
            ' ' +
            part.name +
            ': requires ' +
            quantity.toFixed(2) +
            ', available ' +
            part.currentStock.toFixed(2) +
            '.',
        });
    }
    if (shortages.length)
      throw new ApiException(422, 'INSUFFICIENT_STOCK', {
        message: 'There is not enough stock to complete this job order.',
        details: shortages,
      });
    for (const line of ordered) {
      const remaining = totals.get(line.sparePartId) ?? zero;
      const quantity = Prisma.Decimal.min(line.quantity, remaining);
      if (quantity.isZero()) continue;
      totals.set(line.sparePartId, remaining.minus(quantity));
      const { quantity: _required, ...reference } = line;
      // A part deactivated after the work began is still issued: it was used.
      const record = await this.record(
        tx,
        {
          ...reference,
          type: 'ISSUED',
          quantityChange: quantity.negated(),
        },
        { allowInactivePart: true },
      );
      await this.audit.record(tx, {
        ...audited(record).audit,
        action: 'stock_movement.created',
      });
    }
  }

  private async record(
    tx: Prisma.TransactionClient,
    input: Omit<
      Prisma.StockMovementUncheckedCreateInput,
      'stockAfter' | 'quantityChange'
    > & { quantityChange: Prisma.Decimal },
    { allowInactivePart = false } = {},
  ): Promise<Movement> {
    await tx.$queryRaw`SELECT id FROM spare_parts WHERE id = ${input.sparePartId}::uuid FOR UPDATE`;
    const part = await tx.sparePart.findUnique({
      where: { id: input.sparePartId },
    });
    if (!part) throw new NotFoundException();
    if (!part.isActive && !allowInactivePart)
      throw new ApiException(422, 'PART_INACTIVE', {
        message: 'This spare part is inactive.',
      });

    if (input.vehicleId) {
      const vehicle = await tx.vehicle.findUnique({
        where: { id: input.vehicleId },
        select: { ownership: true },
      });
      if (!vehicle) throw new NotFoundException();
      if (vehicle.ownership !== 'COMPANY') {
        throw new ApiException(422, 'VEHICLE_NOT_COMPANY', {
          message: 'Choose a company vehicle.',
        });
      }
    }
    if (input.vendorId) {
      const vendor = await tx.vendor.findUnique({
        where: { id: input.vendorId },
        select: { isActive: true },
      });
      if (!vendor) throw new NotFoundException();
      if (!vendor.isActive) {
        throw new ApiException(422, 'INACTIVE_REFERENCE', {
          message: 'Choose an active vendor.',
        });
      }
    }
    if (input.type === 'RETURNED') {
      const { _sum } = await tx.stockMovement.aggregate({
        where: {
          sparePartId: part.id,
          vehicleId: input.vehicleId,
          type: { in: ['ISSUED', 'RETURNED'] },
        },
        _sum: { quantityChange: true },
      });
      const outstanding = (_sum.quantityChange ?? zero).negated();
      if (input.quantityChange.gt(outstanding)) {
        const message =
          'Only ' +
          outstanding.toFixed(2) +
          ' is outstanding for this vehicle.';
        throw new ApiException(422, 'RETURN_EXCEEDS_ISSUED', {
          message,
          details: [{ field: 'quantity', message }],
        });
      }
    }
    const stockAfter = part.currentStock.plus(input.quantityChange);
    if (stockAfter.lt(zero)) {
      const message = 'Available stock: ' + part.currentStock.toFixed(2) + '.';
      const field = input.type === 'ADJUSTED' ? 'quantityChange' : 'quantity';
      throw new ApiException(422, 'INSUFFICIENT_STOCK', {
        message,
        details: [{ field, message }],
      });
    }
    if (stockAfter.gt(maxStock)) {
      const message = 'The resulting stock cannot exceed 9,999,999,999.99.';
      throw new ApiException(400, 'VALIDATION_FAILED', {
        message,
        details: [
          {
            field: input.type === 'ADJUSTED' ? 'quantityChange' : 'quantity',
            message,
          },
        ],
      });
    }

    const movement = await tx.stockMovement.create({
      data: { ...input, stockAfter },
      include,
    });
    const latest =
      input.type === 'RECEIVED'
        ? await tx.stockMovement.findFirst({
            where: { sparePartId: part.id, type: 'RECEIVED' },
            orderBy: [
              { movementDate: 'desc' },
              { createdAt: 'desc' },
              { id: 'desc' },
            ],
            select: { unitPrice: true },
          })
        : null;
    await tx.sparePart.update({
      where: { id: part.id },
      data: { currentStock: stockAfter, lastUnitPrice: latest?.unitPrice },
    });
    return movement;
  }
}
