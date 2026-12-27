import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { findPage } from '#src/common/pagination.js';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { AuditService } from '#src/audit/audit.service.js';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import type { AppAbility } from '#src/authz/casl-prisma.js';
import { REQUEST_ABILITY } from '#src/authz/policies.guard.js';
import { ApiException } from '#src/common/api-error.js';
import { CLOCK } from '#src/common/clock.js';
import type { Clock } from '#src/common/clock.js';
import { assertWorkDay, invalidField } from '#src/common/field-error.js';
import { manilaDate } from '#src/compliance/compliance-status.js';
import { toDay } from '#src/compliance/compliance-view.js';
import { assertConfirmed } from '#src/common/confirmations.js';
import type { Warning } from '#src/common/confirmations.js';
import { ChecklistsService } from '#src/checklists/checklists.service.js';
import { Prisma, PrismaClient } from '#src/generated/prisma/client.js';
import { VehiclesService } from '#src/vehicles/vehicles.service.js';
import { approvalQueueWhere } from './approval-queue.js';
import {
  claimOrderNumber,
  lastOrderNumber,
  numberJumpWarnings,
  saveNumber,
} from './job-order-numbers.js';
import {
  allowedApprovalActions,
  isLocked,
  resetForScopeChange,
} from './job-order-transitions.js';
import {
  detailInclude,
  detailView,
  listInclude,
  listView,
} from './job-order-view.js';
import type { DetailOrder } from './job-order-view.js';
import type {
  ChangeNumber,
  MaterialInput,
  OrderCreate,
  OrderList,
  OrderUpdate,
} from './job-orders.schemas.js';
import { materialTotal, orderCosts } from './order-costs.js';

type Tx = Prisma.TransactionClient;
type Line = Prisma.JobOrderMaterialCreateWithoutJobOrderInput;
const unitLabels = { PIECES: 'Pieces', SET: 'Set', LITER: 'Liter' } as const;

@Injectable()
export class JobOrdersService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly cls: ClsService,
    private readonly vehicles: VehiclesService,
    private readonly checklists: ChecklistsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private actor() {
    return this.cls.get<AuthSession>(REQUEST_SESSION).user;
  }

  private ability() {
    return this.cls.get<AppAbility>(REQUEST_ABILITY);
  }

  async list({
    status,
    serviceType,
    vehicleId,
    mechanicId,
    awaitingMyApproval,
    q,
    from,
    to,
    sort,
    page,
    pageSize,
  }: OrderList) {
    const user = this.actor();
    const search = q
      ? { contains: q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const }
      : null;
    const where: Prisma.JobOrderWhereInput = {
      status,
      serviceType,
      vehicleId,
      mechanicId,
      dateRequested:
        from || to
          ? { gte: from && new Date(from), lte: to && new Date(to) }
          : undefined,
      OR: search ? [{ number: search }, { complaint: search }] : undefined,
      AND: awaitingMyApproval ? approvalQueueWhere(user) : undefined,
    };
    const [field, direction] = sort.split(':') as [
      'dateRequested' | 'number' | 'totalCost' | 'submittedAt',
      'asc' | 'desc',
    ];
    const [rows, totalItems] = await Promise.all([
      findPage(page, pageSize, (offset) =>
        this.prisma.jobOrder.findMany({
          where,
          include: listInclude,
          orderBy: [{ [field]: direction }, { id: 'asc' }],
          skip: offset,
          take: pageSize,
        }),
      ),
      this.prisma.jobOrder.count({ where }),
    ]);
    const ability = this.ability();
    return {
      items: rows.map((order) => ({
        ...listView(order),
        approvalActions: allowedApprovalActions(order, ability),
      })),
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / pageSize),
      },
    };
  }

  async get(id: string) {
    return detailView(await this.find(this.prisma, id), this.ability());
  }

  async create(input: OrderCreate) {
    const tx = this.audit.getTransaction();
    const createdById = this.actor().id;
    const {
      sourceChecklistId,
      confirmWarnings,
      materials,
      dateRequested,
      odometer,
      otherCost,
      numberSeq: enteredSeq,
      ...details
    } = input;
    assertWorkDay(dateRequested, manilaDate(this.clock()), 'dateRequested');
    await this.requireVehicle(tx, details.vehicleId);
    if (sourceChecklistId)
      await this.checkSourceChecklist(tx, sourceChecklistId, details.vehicleId);
    await this.checkPeople(tx, details.driverId, details.mechanicId);
    const numberYear = Number(dateRequested.slice(0, 4));
    assertConfirmed(
      [
        ...(await this.odometerWarnings(tx, details.vehicleId, odometer)),
        ...numberJumpWarnings(
          numberYear,
          await lastOrderNumber(tx, numberYear),
          enteredSeq,
        ),
      ],
      confirmWarnings,
    );
    const lines = await this.lines(tx, materials ?? [], []);
    const totals = orderCosts(lines, new Prisma.Decimal(otherCost ?? 0));
    const numbering = await claimOrderNumber(tx, numberYear, enteredSeq);
    const after = await saveNumber(() =>
      tx.jobOrder.create({
        data: {
          ...details,
          sourceChecklistId,
          dateRequested: new Date(dateRequested),
          odometer,
          ...totals,
          createdById,
          ...numbering,
          materials: { create: lines },
          events: {
            create: {
              action: 'CREATE',
              toStatus: 'DRAFT',
              actorId: createdById,
            },
          },
        },
        include: detailInclude,
      }),
    );
    return this.audited(after);
  }

  async update(id: string, input: OrderUpdate) {
    const tx = this.audit.getTransaction();
    await tx.$queryRaw`SELECT id FROM job_orders WHERE id = ${id}::uuid FOR UPDATE`;
    const before = await this.find(tx, id);
    if (isLocked(before.status))
      throw new ApiException(422, 'JOB_ORDER_LOCKED', {
        message: 'This job order cannot be edited.',
      });

    const {
      confirmWarnings,
      materials,
      dateRequested,
      dateStarted,
      dateCompleted,
      otherCost,
      ...details
    } = input;
    if (dateRequested !== toDay(before.dateRequested))
      assertWorkDay(dateRequested, manilaDate(this.clock()), 'dateRequested');
    const storedStart = before.dateStarted && toDay(before.dateStarted);
    const storedEnd = before.dateCompleted && toDay(before.dateCompleted);
    const startChanged =
      dateStarted !== undefined && dateStarted !== storedStart;
    const endChanged =
      dateCompleted !== undefined && dateCompleted !== storedEnd;
    if (startChanged || endChanged) {
      const today = manilaDate(this.clock());
      if (startChanged)
        assertWorkDay(dateStarted ?? undefined, today, 'dateStarted');
      if (endChanged)
        assertWorkDay(dateCompleted ?? undefined, today, 'dateCompleted');
      const start = dateStarted === undefined ? storedStart : dateStarted;
      const end = dateCompleted === undefined ? storedEnd : dateCompleted;
      if (start && end && end < start) {
        throw endChanged
          ? invalidField(
              'dateCompleted',
              'Choose a completion date on or after the start date.',
            )
          : invalidField(
              'dateStarted',
              'Choose a start date on or before the completion date.',
            );
      }
    }
    const vehicleId = details.vehicleId ?? before.vehicleId;
    for (const related of [...new Set([vehicleId, before.vehicleId])].sort()) {
      if (related === vehicleId) await this.requireVehicle(tx, related);
      else await this.vehicles.lockReadable(tx, related);
    }
    await this.checkPeople(
      tx,
      details.driverId !== before.driverId ? details.driverId : undefined,
      details.mechanicId !== before.mechanicId ? details.mechanicId : undefined,
    );
    const warnings: Warning[] = [];
    if (details.odometer !== undefined || vehicleId !== before.vehicleId) {
      const reading =
        details.odometer !== undefined
          ? details.odometer
          : before.odometer?.toFixed(1);
      warnings.push(
        ...(await this.odometerWarnings(tx, vehicleId, reading, id)),
      );
    }
    const lines =
      materials && (await this.lines(tx, materials, before.materials));
    const totals = orderCosts(
      lines ?? before.materials,
      new Prisma.Decimal(otherCost ?? before.otherCost),
    );
    const scopeChanged =
      (details.serviceType !== undefined &&
        details.serviceType !== before.serviceType) ||
      vehicleId !== before.vehicleId ||
      (details.workDescription !== undefined &&
        details.workDescription !== before.workDescription) ||
      !totals.otherCost.eq(before.otherCost) ||
      (lines !== undefined &&
        (lines.length !== before.materials.length ||
          lines.some((line, index) => {
            const old = before.materials[index];
            return (
              line.description !== old.description ||
              line.unit !== old.unit ||
              (line.sparePartId ?? null) !== old.sparePartId ||
              (line.remarks ?? null) !== old.remarks ||
              !line.quantity.eq(old.quantity) ||
              !line.unitPrice.eq(old.unitPrice)
            );
          })));
    const reset = scopeChanged ? resetForScopeChange(before.status) : null;
    if (reset)
      warnings.push({
        code: 'APPROVAL_WILL_RESET',
        field: 'status',
        message: 'Saving sends this job order back for approval.',
      });
    assertConfirmed(warnings, confirmWarnings ?? []);
    const actorId = this.actor().id;
    // Kept until someone else approves, even through a return (BR-20).
    const isNewApprovalEditor =
      scopeChanged &&
      before.status === 'FOR_APPROVAL' &&
      !before.approvalEditorIds.includes(actorId);
    const after = await tx.jobOrder.update({
      where: { id },
      data: {
        ...details,
        ...totals,
        dateRequested: dateRequested && new Date(dateRequested),
        dateStarted: dateStarted ? new Date(dateStarted) : dateStarted,
        dateCompleted: dateCompleted ? new Date(dateCompleted) : dateCompleted,
        materials: lines ? { deleteMany: {}, create: lines } : undefined,
        approvalEditorIds: isNewApprovalEditor ? { push: actorId } : undefined,
        ...(reset && {
          status: reset,
          approvedById: null,
          approvedAt: null,
          submittedById: reset === 'FOR_APPROVAL' ? actorId : null,
          submittedAt: reset === 'FOR_APPROVAL' ? new Date() : null,
          holdReason: null,
          events: {
            create: {
              action: 'REOPEN_FOR_CHANGE',
              fromStatus: before.status,
              toStatus: reset,
              actorId,
            },
          },
        }),
      },
      include: detailInclude,
    });
    if (reset || vehicleId !== before.vehicleId) {
      await this.vehicles.recalculateStatus(before.vehicleId, tx);
      if (vehicleId !== before.vehicleId)
        await this.vehicles.recalculateStatus(vehicleId, tx);
    }
    return this.audited(after, before);
  }

  /** AC-17.5: any status; only the number changes, for the year requested. */
  async changeNumber(id: string, { numberSeq, confirmWarnings }: ChangeNumber) {
    const tx = this.audit.getTransaction();
    await tx.$queryRaw`SELECT id FROM job_orders WHERE id = ${id}::uuid FOR UPDATE`;
    const before = await this.find(tx, id);
    const year = before.dateRequested.getUTCFullYear();
    assertConfirmed(
      numberJumpWarnings(year, await lastOrderNumber(tx, year), numberSeq),
      confirmWarnings,
    );
    const numbering = await claimOrderNumber(tx, year, numberSeq);
    const after = await saveNumber(() =>
      tx.jobOrder.update({
        where: { id },
        data: numbering,
        include: detailInclude,
      }),
    );
    return this.audited(after, before);
  }

  private async find(tx: Tx, id: string) {
    const order = await tx.jobOrder.findUnique({
      where: { id },
      include: detailInclude,
    });
    if (!order) throw new NotFoundException();
    return order;
  }

  private async requireVehicle(tx: Tx, vehicleId: string) {
    const vehicle = await this.vehicles
      .lockReadable(tx, vehicleId)
      .catch((error: unknown) => {
        if (error instanceof NotFoundException)
          throw inactiveReference('vehicleId', 'Choose an existing vehicle.');
        throw error;
      });
    if (vehicle.ownership !== 'COMPANY') {
      throw new ApiException(422, 'VEHICLE_NOT_COMPANY', {
        message: 'Choose a company vehicle.',
      });
    }
    await this.vehicles.assertNotDisposed(vehicleId, tx);
  }

  /** AC-29.2: a job order made from a trip checklist is for the same vehicle. */
  private async checkSourceChecklist(
    tx: Tx,
    checklistId: string,
    vehicleId: string,
  ): Promise<void> {
    const checklist = await this.checklists.findForJobOrder(tx, checklistId);
    const problem = !checklist
      ? {
          field: 'sourceChecklistId',
          message: 'Choose a trip checklist you can open.',
        }
      : checklist.vehicleId !== vehicleId
        ? {
            field: 'vehicleId',
            message: 'The checklist is for another vehicle.',
          }
        : null;
    if (!problem) return;
    throw new ApiException(400, 'VALIDATION_FAILED', {
      message: 'Some fields are invalid.',
      details: [problem],
    });
  }

  private async checkPeople(
    tx: Tx,
    driverId?: string | null,
    mechanicId?: string | null,
  ) {
    if (
      driverId &&
      !(await tx.driver.findFirst({
        where: { id: driverId, isActive: true },
        select: { id: true },
      }))
    ) {
      throw inactiveReference('driverId', 'Choose an active driver.');
    }
    if (
      mechanicId &&
      !(await tx.mechanic.findFirst({
        where: { id: mechanicId, isActive: true },
        select: { id: true },
      }))
    ) {
      throw inactiveReference('mechanicId', 'Choose an active mechanic.');
    }
  }

  private async odometerWarnings(
    tx: Tx,
    vehicleId: string,
    reading: string | null | undefined,
    exclude?: string,
  ): Promise<Warning[]> {
    if (reading == null) return [];
    const latest = await this.vehicles.getLatestOdometer(
      vehicleId,
      tx,
      exclude,
    );
    if (latest && latest.gt(reading)) {
      return [
        {
          field: 'odometer',
          code: 'ODOMETER_BELOW_LATEST',
          message:
            'Latest known odometer: ' +
            latest.toFixed(1) +
            ' km. Confirm the lower reading.',
        },
      ];
    }
    return [];
  }

  private async lines(
    tx: Tx,
    inputs: MaterialInput[],
    prior: DetailOrder['materials'],
  ) {
    const ids = [
      ...new Set(
        inputs.flatMap(({ sparePartId }) => (sparePartId ? [sparePartId] : [])),
      ),
    ];
    const parts = new Map(
      (ids.length
        ? await tx.sparePart.findMany({ where: { id: { in: ids } } })
        : []
      ).map((part) => [part.id, part]),
    );
    const snapshots = new Map<string, DetailOrder['materials']>();
    for (const line of prior) {
      if (!line.sparePartId) continue;
      const matching = snapshots.get(line.sparePartId) ?? [];
      matching.push(line);
      snapshots.set(line.sparePartId, matching);
    }
    return inputs.map((input, index) => {
      const part = input.sparePartId ? parts.get(input.sparePartId) : undefined;
      const snapshot = input.sparePartId
        ? snapshots.get(input.sparePartId)?.shift()
        : undefined;
      if (input.sparePartId && !snapshot && !part?.isActive) {
        throw inactiveReference(
          'materials.' + String(index) + '.sparePartId',
          'Choose an active spare part.',
        );
      }
      const quantity = new Prisma.Decimal(input.quantity);
      const unitPrice =
        snapshot?.unitPrice ??
        part?.lastUnitPrice ??
        new Prisma.Decimal(input.unitPrice);
      return {
        lineNo: index + 1,
        description: snapshot?.description ?? part?.name ?? input.description,
        unit: snapshot?.unit ?? (part ? unitLabels[part.unit] : input.unit),
        quantity,
        unitPrice,
        lineTotal: materialTotal(quantity, unitPrice),
        sparePartId: input.sparePartId,
        remarks: input.remarks,
      } satisfies Omit<Line, 'sparePart'> & { sparePartId?: string | null };
    });
  }

  private audited(
    after: DetailOrder,
    before?: DetailOrder,
  ): AuditedResult<ReturnType<typeof detailView>> {
    const value = detailView(after, this.ability());
    return {
      value,
      audit: {
        entityType: 'JobOrder',
        entityId: after.id,
        actorId: this.actor().id,
        before: before && detailView(before),
        after: detailView(after),
      },
    };
  }
}

function inactiveReference(field: string, message: string) {
  return new ApiException(422, 'INACTIVE_REFERENCE', {
    message,
    details: [{ field, message }],
  });
}
