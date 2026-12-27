import { ForbiddenError, subject } from '@casl/ability';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { AuditService, formatPersonName } from '#src/audit/audit.service.js';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import type { AppAbility } from '#src/authz/casl-prisma.js';
import { REQUEST_ABILITY } from '#src/authz/policies.guard.js';
import { ApiException } from '#src/common/api-error.js';
import { CLOCK } from '#src/common/clock.js';
import type { Clock } from '#src/common/clock.js';
import { assertDayAtMost, invalidField } from '#src/common/field-error.js';
import { manilaDate } from '#src/compliance/compliance-status.js';
import { toDay } from '#src/compliance/compliance-view.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import type { JobOrderAction, Prisma } from '#src/generated/prisma/client.js';
import { SparePartsService } from '#src/spare-parts/spare-parts.service.js';
import { VehiclesService } from '#src/vehicles/vehicles.service.js';
import { nextStatus } from './job-order-transitions.js';
import type { Transition } from './job-order-transitions.js';
import { detailInclude, detailView } from './job-order-view.js';

const eventActions = {
  submit: 'SUBMIT',
  return: 'RETURN',
  approve: 'APPROVE',
  start: 'START',
  hold: 'HOLD',
  resume: 'RESUME',
  complete: 'COMPLETE',
  cancel: 'CANCEL',
} as const satisfies Record<Transition, JobOrderAction>;
const decisionMessages = {
  APPROVE: 'approved',
  RETURN: 'returned',
  CANCEL: 'cancelled',
} as const;

export interface TransitionInput {
  note?: string;
  reason?: string;
  dateStarted?: string;
  dateCompleted?: string;
  /** The version the approver was looking at (AC-20.6). */
  expectedUpdatedAt?: string;
}

@Injectable()
export class JobOrderLifecycleService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly cls: ClsService,
    private readonly vehicles: VehiclesService,
    private readonly spareParts: SparePartsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async change(
    id: string,
    action: Transition,
    input: TransitionInput = {},
  ): Promise<AuditedResult<ReturnType<typeof detailView>>> {
    const tx = this.audit.getTransaction();
    const actorId = this.cls.get<AuthSession>(REQUEST_SESSION).user.id;
    const ability = this.cls.get<AppAbility>(REQUEST_ABILITY);
    await tx.$queryRaw`SELECT id FROM job_orders WHERE id = ${id}::uuid FOR UPDATE`;
    const before = await tx.jobOrder.findUnique({
      where: { id },
      include: detailInclude,
    });
    if (!before) throw new NotFoundException();
    if (action === 'approve') {
      ForbiddenError.from(ability).throwUnlessCan(
        'approve',
        subject('JobOrder', before),
      );
    }
    const status = nextStatus(before.status, action);
    if (!status) return this.rejectTransition(tx, id, action);

    await this.vehicles.lockReadable(tx, before.vehicleId);
    if (action !== 'cancel')
      await this.vehicles.assertNotDisposed(before.vehicleId, tx);
    const now = this.clock();
    const updates: Prisma.JobOrderUncheckedUpdateManyInput = { status };
    switch (action) {
      case 'submit':
        if (!before.complaint.trim())
          throw new ApiException(422, 'JOB_ORDER_INCOMPLETE', {
            message: 'Enter a complaint before submitting.',
          });
        Object.assign(updates, {
          submittedById: actorId,
          submittedAt: now,
          returnNote: null,
        });
        break;
      case 'return':
        Object.assign(updates, {
          returnNote: input.note,
          submittedById: null,
          submittedAt: null,
          approvedById: null,
          approvedAt: null,
        });
        // AC-20.7: someone else may resubmit, and the submitter stays blocked.
        if (
          before.submittedById &&
          !before.approvalEditorIds.includes(before.submittedById)
        )
          updates.approvalEditorIds = { push: before.submittedById };
        break;
      case 'approve':
        Object.assign(updates, {
          approvedById: actorId,
          approvedAt: now,
          approvalEditorIds: [],
        });
        break;
      case 'start': {
        const today = manilaDate(now);
        const start = input.dateStarted ?? today;
        assertDayAtMost(start, today, 'dateStarted');
        if (before.dateCompleted && start > toDay(before.dateCompleted)) {
          throw invalidField(
            'dateStarted',
            'Choose a start date on or before the completion date.',
          );
        }
        updates.dateStarted = new Date(start);
        break;
      }
      case 'hold':
        updates.holdReason = input.reason;
        break;
      case 'resume':
        updates.holdReason = null;
        break;
      case 'complete':
        if (!input.dateCompleted)
          throw invalidField('dateCompleted', 'Enter the completion date.');
        if (!before.dateStarted) {
          const message =
            'Restore the start date in the job order before completing it.';
          throw new ApiException(422, 'JOB_ORDER_START_DATE_REQUIRED', {
            message,
            details: [{ field: 'dateCompleted', message }],
          });
        }
        assertDayAtMost(input.dateCompleted, manilaDate(now), 'dateCompleted');
        if (input.dateCompleted < toDay(before.dateStarted)) {
          throw invalidField(
            'dateCompleted',
            'Choose a completion date on or after the start date.',
          );
        }
        Object.assign(updates, {
          dateCompleted: new Date(input.dateCompleted),
          completedAt: now,
          completedById: actorId,
        });
        break;
      case 'cancel':
        updates.cancelReason = input.reason;
        break;
    }

    const written = await tx.jobOrder.updateMany({
      where: {
        id,
        status: before.status,
        updatedAt: input.expectedUpdatedAt ?? before.updatedAt,
      },
      data: updates,
    });
    if (written.count !== 1)
      throw action === 'approve' ? editedSinceOpened() : changed();

    if (action === 'complete' && input.dateCompleted) {
      const movementDate = new Date(input.dateCompleted);
      await this.spareParts.issueForJobOrder(
        before.materials.flatMap((line) =>
          line.sparePartId
            ? [
                {
                  sparePartId: line.sparePartId,
                  quantity: line.quantity,
                  vehicleId: before.vehicleId,
                  jobOrderId: id,
                  movementDate,
                  createdById: actorId,
                },
              ]
            : [],
        ),
        tx,
      );
    }
    await tx.jobOrderEvent.create({
      data: {
        jobOrderId: id,
        action: eventActions[action],
        fromStatus: before.status,
        toStatus: status,
        note: input.note ?? input.reason,
        actorId,
      },
    });
    await this.vehicles.recalculateStatus(before.vehicleId, tx);
    const after = await tx.jobOrder.findUniqueOrThrow({
      where: { id },
      include: detailInclude,
    });
    return {
      value: detailView(after, ability),
      audit: {
        entityType: 'JobOrder',
        entityId: id,
        actorId,
        before: detailView(before),
        after: detailView(after),
      },
    };
  }

  async events(id: string) {
    await this.requireOrder(id);
    const events = await this.prisma.jobOrderEvent.findMany({
      where: { jobOrderId: id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: {
        actor: {
          select: {
            id: true,
            firstName: true,
            middleName: true,
            lastName: true,
          },
        },
      },
    });
    return events.map((event) => ({
      id: event.id,
      action: event.action,
      fromStatus: event.fromStatus,
      toStatus: event.toStatus,
      note: event.note,
      actor: { id: event.actor.id, name: formatPersonName(event.actor) },
      createdAt: event.createdAt.toISOString(),
    }));
  }

  async history(id: string, pagination: { page: number; pageSize: number }) {
    await this.requireOrder(id);
    return this.audit.listHistory('JobOrder', id, pagination);
  }

  private async requireOrder(id: string) {
    if (
      !(await this.prisma.jobOrder.findUnique({
        where: { id },
        select: { id: true },
      }))
    ) {
      throw new NotFoundException();
    }
  }

  private async rejectTransition(
    tx: Prisma.TransactionClient,
    id: string,
    action: Transition,
  ): Promise<never> {
    const last = await tx.jobOrderEvent.findFirst({
      where: { jobOrderId: id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { action: true },
    });
    if (last?.action === eventActions[action]) throw changed(last.action);
    if (
      (action === 'approve' || action === 'return') &&
      (last?.action === 'APPROVE' ||
        last?.action === 'RETURN' ||
        last?.action === 'CANCEL')
    ) {
      throw changed(last.action);
    }
    throw new ApiException(422, 'INVALID_TRANSITION', {
      message: 'This action is not allowed in the current job order state.',
    });
  }
}

function editedSinceOpened() {
  return new ApiException(409, 'JOB_ORDER_STATE_CHANGED', {
    message:
      'This job order changed after you opened it. Review the latest version, then approve.',
  });
}

function changed(last?: JobOrderAction) {
  const decision =
    last === 'APPROVE' || last === 'RETURN' || last === 'CANCEL'
      ? decisionMessages[last]
      : null;
  return new ApiException(409, 'JOB_ORDER_STATE_CHANGED', {
    message: decision
      ? 'This job order was already ' + decision + '.'
      : 'This job order changed. Refresh and try again.',
  });
}
