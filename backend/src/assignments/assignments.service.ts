import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { findPage } from '#src/common/pagination.js';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { AuditService } from '#src/audit/audit.service.js';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import { accessibleBy } from '#src/authz/casl-prisma.js';
import type { AppAbility } from '#src/authz/casl-prisma.js';
import { REQUEST_ABILITY } from '#src/authz/policies.guard.js';
import { ApiException } from '#src/common/api-error.js';
import { CLOCK } from '#src/common/clock.js';
import type { Clock } from '#src/common/clock.js';
import { assertConfirmed } from '#src/common/confirmations.js';
import type { Paginated } from '#src/common/schemas.js';
import type { DriverView } from '#src/drivers/driver-view.js';
import { DriversService } from '#src/drivers/drivers.service.js';
import { Prisma, PrismaClient } from '#src/generated/prisma/client.js';
import type { VehicleRecord } from '#src/vehicles/vehicle-view.js';
import { VehiclesService } from '#src/vehicles/vehicles.service.js';
import {
  assignmentSelect,
  toAssignmentSnapshot,
  toAssignmentView,
} from './assignment-view.js';
import type { AssignmentRecord, AssignmentView } from './assignment-view.js';
import type {
  CreateAssignmentInput,
  EndAssignmentInput,
  ListAssignmentsQuery,
} from './assignments.schemas.js';

type Tx = Prisma.TransactionClient;

const DAY_MS = 86_400_000;
const dayFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

function manilaMidnight(day: string): Date {
  return new Date(day + 'T00:00:00+08:00');
}
const DEACTIVATED_REASON = 'Driver deactivated';
const CHANGED_MESSAGE = 'This assignment changed. Refresh and try again.';

function assignmentChanged(): ApiException {
  return new ApiException(409, 'ASSIGNMENT_CHANGED', {
    message: CHANGED_MESSAGE,
  });
}

function invalidReference(field: string, message: string): ApiException {
  return new ApiException(400, 'VALIDATION_FAILED', {
    message: 'Some fields are invalid.',
    details: [{ field, message }],
  });
}

@Injectable()
export class AssignmentsService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly cls: ClsService,
    private readonly audit: AuditService,
    private readonly drivers: DriversService,
    private readonly vehicles: VehiclesService,
  ) {}

  async list(query: ListAssignmentsQuery): Promise<Paginated<AssignmentView>> {
    const { page, pageSize } = query;
    const where: Prisma.AssignmentWhereInput = {
      AND: [
        accessibleBy(this.ability(), 'read').ofType('Assignment'),
        listWhere(query),
      ],
    };
    const [records, totalItems] = await Promise.all([
      findPage(page, pageSize, (offset) =>
        this.prisma.assignment.findMany({
          where,
          orderBy: [
            { startedAt: query.sort === 'startedAt:asc' ? 'asc' : 'desc' },
            { id: 'asc' },
          ],
          select: assignmentSelect,
          skip: offset,
          take: pageSize,
        }),
      ),
      this.prisma.assignment.count({ where }),
    ]);
    return {
      items: records.map(toAssignmentView),
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / pageSize),
      },
    };
  }

  /** Assigns a driver, or transfers them from their current vehicle (AC-26.1, AC-26.2). */
  async create(
    input: CreateAssignmentInput,
  ): Promise<AuditedResult<AssignmentView>> {
    const tx = this.audit.getTransaction();
    // Driver first, then vehicle: every assignment change locks in this order.
    const driver = await this.drivers.lockForAssignment(tx, input.driverId);
    if (!driver) throw invalidReference('driverId', 'Select a driver.');
    const vehicle = await this.lockVehicle(tx, input.vehicleId);
    await this.assertAssignable(tx, driver, vehicle);
    const [driverCurrent, vehicleCurrent] = await Promise.all([
      currentAssignment(tx, { driverId: driver.id }),
      currentAssignment(tx, { vehicleId: vehicle.id }),
    ]);
    if (
      (driverCurrent?.id ?? null) !== input.expectedDriverAssignmentId ||
      (vehicleCurrent?.id ?? null) !== input.expectedVehicleAssignmentId
    )
      throw assignmentChanged();
    if (vehicleCurrent) {
      throw new ApiException(422, 'VEHICLE_ALREADY_ASSIGNED', {
        message: `${vehicle.plateNumber} already has a driver. Release them first.`,
      });
    }
    assertConfirmed(licenseWarnings(driver), input.confirmWarnings);

    const now = this.clock();
    if (driverCurrent) {
      const reason = [`Transferred to ${vehicle.plateNumber}`, input.note]
        .filter(Boolean)
        .join(': ');
      await this.endInTx(tx, driverCurrent, reason, now);
    }
    const created = await this.saveRace(() =>
      tx.assignment.create({
        data: {
          driverId: driver.id,
          vehicleId: vehicle.id,
          startedAt: now,
          startedById: this.userId(),
        },
        select: assignmentSelect,
      }),
    );
    await this.vehicles.recalculateStatus(vehicle.id, tx);
    return {
      value: toAssignmentView(created),
      audit: {
        entityType: 'Assignment',
        entityId: created.id,
        actorId: this.userId(),
        after: toAssignmentSnapshot(created),
        metadata:
          !driverCurrent && input.note ? { note: input.note } : undefined,
      },
    };
  }

  /** Releases a driver (AC-26.3); ending twice is a stale form. */
  async end(
    assignmentId: string,
    { note }: EndAssignmentInput,
  ): Promise<AuditedResult<AssignmentView>> {
    const tx = this.audit.getTransaction();
    await tx.$queryRaw`SELECT id FROM assignments WHERE id = ${assignmentId}::uuid FOR UPDATE`;
    const before = await tx.assignment.findFirst({
      where: {
        AND: [
          accessibleBy(this.ability(), 'read').ofType('Assignment'),
          { id: assignmentId },
        ],
      },
      select: assignmentSelect,
    });
    if (!before) throw new NotFoundException();
    if (before.endedAt) throw assignmentChanged();
    const after = await this.endInTx(tx, before, note || null, this.clock(), {
      isAudited: false,
    });
    return {
      value: toAssignmentView(after),
      audit: {
        entityType: 'Assignment',
        entityId: after.id,
        actorId: this.userId(),
        before: toAssignmentSnapshot(before),
        after: toAssignmentSnapshot(after),
      },
    };
  }

  /** AC-25.5: deactivating a driver ends their current assignment in the same transaction. */
  async endForDriver(driverId: string, actorId: string, tx: Tx): Promise<void> {
    const current = await currentAssignment(tx, { driverId });
    if (!current) return;
    await this.endInTx(tx, current, DEACTIVATED_REASON, this.clock(), {
      actorId,
    });
  }

  /** For the vehicle's derived status (BR-07). */
  async hasCurrentDriver(vehicleId: string, tx: Tx): Promise<boolean> {
    return (await currentAssignment(tx, { vehicleId })) !== null;
  }

  /**
   * Ends an assignment and recalculates its vehicle. Ends other than the
   * route's own are audited here, so each closed assignment has its entry.
   */
  private async endInTx(
    tx: Tx,
    current: AssignmentRecord,
    endReason: string | null,
    now: Date,
    { actorId = this.userId(), isAudited = true } = {},
  ): Promise<AssignmentRecord> {
    const ended = await tx.assignment.update({
      where: { id: current.id },
      data: { endedAt: now, endedById: actorId, endReason },
      select: assignmentSelect,
    });
    await this.vehicles.recalculateStatus(current.vehicleId, tx);
    if (isAudited)
      await this.audit.record(tx, {
        action: 'assignment.ended',
        entityType: 'Assignment',
        entityId: ended.id,
        actorId,
        before: toAssignmentSnapshot(current),
        after: toAssignmentSnapshot(ended),
      });
    return ended;
  }

  private async lockVehicle(tx: Tx, vehicleId: string): Promise<VehicleRecord> {
    try {
      return await this.vehicles.lockReadable(tx, vehicleId);
    } catch (error) {
      if (error instanceof NotFoundException)
        throw invalidReference('vehicleId', 'Select a vehicle.');
      throw error;
    }
  }

  private async assertAssignable(
    tx: Tx,
    driver: DriverView,
    vehicle: VehicleRecord,
  ): Promise<void> {
    if (!driver.isActive) {
      throw new ApiException(422, 'DRIVER_INACTIVE', {
        message: 'This driver is inactive.',
      });
    }
    if (vehicle.ownership !== 'COMPANY') {
      throw new ApiException(422, 'VEHICLE_NOT_COMPANY', {
        message: 'Only Company vehicles get drivers.',
      });
    }
    await this.vehicles.assertNotDisposed(vehicle.id, tx);
  }

  /** BR-24 backstop: the partial unique indexes stop a racing second assignment. */
  private async saveRace(
    write: () => Promise<AssignmentRecord>,
  ): Promise<AssignmentRecord> {
    try {
      return await write();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw assignmentChanged();
      throw error;
    }
  }

  private userId(): string {
    return this.cls.get<AuthSession>(REQUEST_SESSION).user.id;
  }

  private ability(): AppAbility {
    return this.cls.get<AppAbility>(REQUEST_ABILITY);
  }
}

function currentAssignment(
  tx: Tx,
  where: { driverId: string } | { vehicleId: string },
): Promise<AssignmentRecord | null> {
  return tx.assignment.findFirst({
    where: { ...where, endedAt: null },
    select: assignmentSelect,
  });
}

/** AC-26.5: an expired license is a warning the officer confirms. */
export function licenseWarnings(
  driver: Pick<DriverView, 'licenseStatus' | 'licenseExpiresOn'>,
) {
  if (driver.licenseStatus !== 'EXPIRED') return [];
  return [
    {
      code: 'LICENSE_EXPIRED' as const,
      field: 'driverId',
      message: `This driver's license expired on ${dayFormat.format(new Date(driver.licenseExpiresOn + 'T00:00:00Z'))}.`,
    },
  ];
}

function listWhere(query: ListAssignmentsQuery): Prisma.AssignmentWhereInput {
  return {
    driverId: query.driverId,
    vehicleId: query.vehicleId,
    ...(query.current !== undefined && {
      endedAt: query.current ? null : { not: null },
    }),
    // `from` and `to` are whole Manila days.
    startedAt: {
      gte: query.from ? manilaMidnight(query.from) : undefined,
      lt: query.to
        ? new Date(manilaMidnight(query.to).getTime() + DAY_MS)
        : undefined,
    },
  };
}
