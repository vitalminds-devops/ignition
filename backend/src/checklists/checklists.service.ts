import { ForbiddenError, subject } from '@casl/ability';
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
import { assertCapturedAt } from '#src/common/captured-at.js';
import { CLOCK } from '#src/common/clock.js';
import type { Clock } from '#src/common/clock.js';
import { assertConfirmed } from '#src/common/confirmations.js';
import type { WarningCode } from '#src/common/confirmations.js';
import {
  EARLIEST_WORK_DAY,
  TOO_EARLY_MESSAGE,
} from '#src/common/field-error.js';
import type { Paginated } from '#src/common/schemas.js';
import { FilesService } from '#src/files/files.service.js';
import { Prisma, PrismaClient } from '#src/generated/prisma/client.js';
import { assertLookupReferences } from '#src/lookups/lookup-references.js';
import { VehiclesService } from '#src/vehicles/vehicles.service.js';
import type { VehicleRef } from '#src/vehicles/vehicles.service.js';
import {
  isTripTooLong,
  tripDistance,
  tripDistanceWarning,
} from './checklist-rules.js';
import {
  checklistSelect,
  checklistSummarySelect,
  hasIssues,
  OVERDUE_AFTER_MS,
  toChecklistSnapshot,
  toChecklistSummary,
  toChecklistView,
} from './checklist-view.js';
import type {
  ChecklistRecord,
  ChecklistSummary,
  ChecklistView,
} from './checklist-view.js';
import type {
  CompleteChecklistInput,
  CreateChecklistInput,
  ListChecklistsQuery,
  UpdateChecklistInput,
} from './checklists.schemas.js';

type Tx = Prisma.TransactionClient;

interface EarlierTrips {
  startedBefore: Date;
  exceptId: string;
}
const DAY_MS = 86_400_000;
const kmFormat = new Intl.NumberFormat('en-PH', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const tripStartFormat = new Intl.DateTimeFormat('en-PH', {
  dateStyle: 'medium',
  timeStyle: 'medium',
  timeZone: 'Asia/Manila',
});

function assertManualStart(start: Date, now: Date): void {
  if (start > now)
    throw invalid(
      'startedAt',
      'Choose a trip start at or before the current time.',
    );
  if (start < manilaMidnight(EARLIEST_WORK_DAY))
    throw invalid('startedAt', TOO_EARLY_MESSAGE);
}

export interface VehicleChoice extends VehicleRef {
  lastOdometerOut: string | null;
}

export interface NewChecklistContext {
  assignedVehicle: VehicleChoice | null;
  availableVehicles: VehicleChoice[];
  openChecklist: { id: string; vehicle: VehicleRef; startedAt: Date } | null;
}

function invalid(field: string, message: string): ApiException {
  return new ApiException(400, 'VALIDATION_FAILED', {
    message: 'Some fields are invalid.',
    details: [{ field, message }],
  });
}

function manilaMidnight(day: string): Date {
  return new Date(day + 'T00:00:00+08:00');
}

@Injectable()
export class ChecklistsService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly cls: ClsService,
    private readonly audit: AuditService,
    private readonly vehicles: VehiclesService,
    private readonly files: FilesService,
  ) {}

  /** AC-27.1, AC-27.1a, AC-27.3: what the new checklist form starts from. */
  async newContext(): Promise<NewChecklistContext> {
    const { driverId } = this.session().user;
    const assignedId = driverId
      ? await currentVehicleId(this.prisma, driverId)
      : null;
    const [assigned, available, open] = await Promise.all([
      assignedId
        ? this.prisma.vehicle.findUnique({
            where: { id: assignedId },
            select: { id: true, plateNumber: true, brand: true, model: true },
          })
        : null,
      assignedId ? [] : this.vehicles.listTripVehicles(),
      driverId
        ? this.prisma.checklist.findFirst({
            where: { driverId, status: 'OPEN' },
            orderBy: { startedAt: 'desc' },
            select: {
              id: true,
              startedAt: true,
              vehicle: checklistSummarySelect.vehicle,
            },
          })
        : null,
    ]);
    const vehicles = assigned ? [assigned, ...available] : available;
    const readings = await lastReadings(
      this.prisma,
      vehicles.map(({ id }) => id),
    );
    const choice = (vehicle: VehicleRef): VehicleChoice => ({
      ...vehicle,
      lastOdometerOut: readings.get(vehicle.id)?.toFixed(1) ?? null,
    });
    return {
      assignedVehicle: assigned && choice(assigned),
      availableVehicles: available.map(choice),
      openChecklist: open,
    };
  }

  async list(query: ListChecklistsQuery): Promise<Paginated<ChecklistSummary>> {
    const { page, pageSize } = query;
    const where: Prisma.ChecklistWhereInput = {
      AND: [this.readScope(), listWhere(query, this.clock())],
    };
    const direction = query.sort === 'startedAt:asc' ? 'asc' : 'desc';
    const [records, totalItems] = await Promise.all([
      findPage(page, pageSize, (offset) =>
        this.prisma.checklist.findMany({
          where,
          orderBy: [{ startedAt: direction }, { id: direction }],
          select: checklistSummarySelect,
          skip: offset,
          take: pageSize,
        }),
      ),
      this.prisma.checklist.count({ where }),
    ]);
    const now = this.clock();
    return {
      items: records.map((record) => toChecklistSummary(record, now)),
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / pageSize),
      },
    };
  }

  async get(checklistId: string): Promise<ChecklistView> {
    const record = await this.prisma.checklist.findFirst({
      where: { AND: [this.readScope(), { id: checklistId }] },
      select: checklistSelect,
    });
    if (!record) throw new NotFoundException();
    return this.toView(this.prisma, record);
  }

  /** US-27: files a pre-trip checklist as Open (BR-26 to BR-28). */
  async create(
    input: CreateChecklistInput,
  ): Promise<AuditedResult<ChecklistView>> {
    const tx = this.audit.getTransaction();
    const { user } = this.session();
    const now = this.clock();
    if (input.capturedAt) assertCapturedAt(input.capturedAt, now);
    else assertManualStart(input.startedAt, now);
    const driverId = await this.resolveDriver(tx, input.driverId);
    ForbiddenError.from(this.ability()).throwUnlessCan(
      'create',
      subject('Checklist', { driverId }),
    );
    // The driver lock above and this vehicle lock serialize creates, so the open
    // check below can't race (BR-27, BR-45).
    await this.checkVehicle(tx, input.vehicleId, driverId);
    await assertLookupReferences(tx, [
      { field: 'originSiteId', type: 'SITE_AREA', id: input.originSiteId },
      {
        field: 'destinationSiteId',
        type: 'SITE_AREA',
        id: input.destinationSiteId,
      },
    ]);
    await assertNoOpenChecklist(tx, input.vehicleId, driverId, this.ability());
    await assertOdometerIn(
      tx,
      input.vehicleId,
      new Prisma.Decimal(input.odometerIn),
    );
    await this.attachPhoto(tx, input.odometerInPhotoId);
    const {
      inspection,
      tools,
      driverId: _driverId,
      capturedAt,
      ...fields
    } = input;
    const record = await tx.checklist.create({
      data: {
        ...fields,
        ...inspection,
        startedAt: capturedAt ?? fields.startedAt,
        driverId,
        hasIssues: hasIssues(inspection),
        createdById: user.id,
        toolLines: {
          create: tools.map((tool, index) => ({ ...tool, lineNo: index + 1 })),
        },
      },
      select: checklistSelect,
    });
    return this.audited(tx, record);
  }

  /** US-28: records the odometer out and ends the trip (AC-28.1 to AC-28.4, BR-29). */
  async complete(
    checklistId: string,
    input: CompleteChecklistInput,
  ): Promise<AuditedResult<ChecklistView>> {
    const tx = this.audit.getTransaction();
    const before = await this.lockReadable(tx, checklistId);
    if (before.status === 'COMPLETED') {
      throw new ApiException(422, 'CHECKLIST_COMPLETED', {
        message: 'This checklist is already completed.',
      });
    }
    ForbiddenError.from(this.ability()).throwUnlessCan(
      'update',
      subject('Checklist', before),
    );
    const now = this.clock();
    if (input.capturedAt) {
      assertCapturedAt(input.capturedAt, now, before.startedAt);
    } else if (now < before.startedAt) {
      const message = `Try again at ${tripStartFormat.format(before.startedAt)} Manila time, when the recorded trip starts.`;
      throw new ApiException(422, 'TRIP_START_IN_FUTURE', { message });
    }
    const odometerOut = new Prisma.Decimal(input.odometerOut);
    assertOutNotBelowIn(before.odometerIn, odometerOut);
    const distance = tripDistance(before.odometerIn, odometerOut);
    assertDistance(distance, input.confirmWarnings);
    await this.attachPhoto(tx, input.odometerOutPhotoId);
    const after = await tx.checklist.update({
      where: { id: checklistId },
      data: {
        status: 'COMPLETED',
        odometerOut,
        odometerOutPhotoId: input.odometerOutPhotoId,
        distance,
        completedAt: input.capturedAt ?? now,
      },
      select: checklistSelect,
    });
    return this.audited(tx, after, before);
  }

  /** AC-30.1, AC-30.3: corrections; a changed reading keeps its photo unless a new one is sent (BR-28). */
  async update(
    checklistId: string,
    input: UpdateChecklistInput,
  ): Promise<AuditedResult<ChecklistView>> {
    const tx = this.audit.getTransaction();
    const before = await this.lockReadable(tx, checklistId);
    ForbiddenError.from(this.ability()).throwUnlessCan(
      'update',
      subject('Checklist', before),
    );
    const { confirmWarnings, inspection, tools, ...fields } = input;
    const startChanged =
      input.startedAt !== undefined &&
      input.startedAt.getTime() !== before.startedAt.getTime();
    if (startChanged && input.startedAt) {
      assertManualStart(input.startedAt, this.clock());
      if (before.completedAt && input.startedAt > before.completedAt) {
        throw invalid(
          'startedAt',
          'Choose a start at or before the recorded completion.',
        );
      }
    }
    const distance = await this.checkReadings(tx, before, input, startChanged);
    if (distance) assertDistance(distance, confirmWarnings);
    await assertLookupReferences(tx, [
      {
        field: 'originSiteId',
        type: 'SITE_AREA',
        id: fields.originSiteId,
        currentId: before.originSite.id,
      },
      {
        field: 'destinationSiteId',
        type: 'SITE_AREA',
        id: fields.destinationSiteId,
        currentId: before.destinationSite.id,
      },
    ]);
    const after = await tx.checklist.update({
      where: { id: checklistId },
      data: {
        ...fields,
        ...inspection,
        hasIssues: inspection && hasIssues(inspection),
        distance,
        toolLines: tools && {
          deleteMany: {},
          create: tools.map((tool, index) => ({ ...tool, lineNo: index + 1 })),
        },
      },
      select: checklistSelect,
    });
    return this.audited(tx, after, before);
  }

  /**
   * The odometer rules for a correction: odometer in stays at or above
   * earlier trips, out at or above in, and a raised reading at or below later
   * trips. A lowered one skips the later-trip rule, so an old mistake can be fixed.
   * Returns the new distance when a reading of a Completed checklist changed.
   */
  private async checkReadings(
    tx: Tx,
    before: ChecklistRecord,
    input: UpdateChecklistInput,
    startChanged: boolean,
  ): Promise<Prisma.Decimal | undefined> {
    if (
      before.status === 'OPEN' &&
      (input.odometerOut !== undefined ||
        input.odometerOutPhotoId !== undefined)
    )
      throw invalid('odometerOut', 'Record the odometer out with End trip.');
    const isInChanged = await this.checkReading(tx, {
      current: before.odometerIn,
      next: input.odometerIn,
      currentPhotoId: before.odometerInPhoto.id,
      nextPhotoId: input.odometerInPhotoId,
    });
    const isOutChanged = await this.checkReading(tx, {
      current: before.odometerOut,
      next: input.odometerOut,
      currentPhotoId: before.odometerOutPhoto?.id,
      nextPhotoId: input.odometerOutPhotoId,
    });
    const odometerIn = input.odometerIn
      ? new Prisma.Decimal(input.odometerIn)
      : before.odometerIn;
    if (isInChanged || startChanged) {
      await assertOdometerIn(
        tx,
        before.vehicle.id,
        odometerIn,
        {
          startedBefore: input.startedAt ?? before.startedAt,
          exceptId: before.id,
        },
        startChanged ? 'startedAt' : 'odometerIn',
      );
    }
    const odometerOut = input.odometerOut
      ? new Prisma.Decimal(input.odometerOut)
      : before.odometerOut;
    if (startChanged && input.startedAt && input.startedAt < before.startedAt) {
      const later = await tx.checklist.findFirst({
        where: {
          vehicleId: before.vehicle.id,
          id: { not: before.id },
          startedAt: { gt: input.startedAt, lte: before.startedAt },
          odometerIn: {
            lt: Prisma.Decimal.max(odometerIn, odometerOut ?? odometerIn),
          },
        },
        select: { id: true },
      });
      if (later) {
        throw invalid(
          'startedAt',
          'This start would put a higher odometer reading before a later trip.',
        );
      }
    }
    if (!isInChanged && !isOutChanged) return undefined;
    if (odometerOut) assertOutNotBelowIn(odometerIn, odometerOut);
    const highest = odometerOut ?? odometerIn;
    if (highest.gt(before.odometerOut ?? before.odometerIn)) {
      await assertNotAboveLater(tx, before.vehicle.id, highest, {
        startedAfter: input.startedAt ?? before.startedAt,
        exceptId: before.id,
        field: odometerOut ? 'odometerOut' : 'odometerIn',
      });
    }
    if (!odometerOut) return undefined;
    return tripDistance(odometerIn, odometerOut);
  }

  /** Whether a reading changes; a new photo, when sent, replaces the current one. */
  private async checkReading(
    tx: Tx,
    reading: {
      current: Prisma.Decimal | null;
      next: string | undefined;
      currentPhotoId: string | undefined;
      nextPhotoId: string | undefined;
    },
  ): Promise<boolean> {
    const isChanged =
      reading.next !== undefined &&
      !(reading.current?.equals(reading.next) ?? false);
    if (
      reading.nextPhotoId !== undefined &&
      reading.nextPhotoId !== reading.currentPhotoId
    )
      await this.attachPhoto(tx, reading.nextPhotoId);
    return isChanged;
  }

  private attachPhoto(tx: Tx, photoId: string): Promise<void> {
    return this.files.lockForAttachment(
      tx,
      photoId,
      'ODOMETER_PHOTO',
      this.session().user.id,
    );
  }

  /** Locks a checklist the user can see, for a change in `tx`. */
  private async lockReadable(
    tx: Tx,
    checklistId: string,
  ): Promise<ChecklistRecord> {
    const accessible = { AND: [this.readScope(), { id: checklistId }] };
    const trip = await tx.checklist.findFirst({
      where: accessible,
      select: { vehicleId: true },
    });
    if (!trip) throw new NotFoundException();
    // Create already takes the vehicle lock. Corrections and completions
    // acquire it before the checklist so histories are read after prior writes.
    await tx.$queryRaw`SELECT id FROM vehicles WHERE id = ${trip.vehicleId}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM checklists WHERE id = ${checklistId}::uuid FOR UPDATE`;
    const record = await tx.checklist.findFirst({
      where: accessible,
      select: checklistSelect,
    });
    if (!record) throw new NotFoundException();
    return record;
  }

  private async audited(
    tx: Tx,
    after: ChecklistRecord,
    before?: ChecklistRecord,
  ): Promise<AuditedResult<ChecklistView>> {
    return {
      value: await this.toView(tx, after),
      audit: {
        entityType: 'Checklist',
        entityId: after.id,
        actorId: this.session().user.id,
        before: before && toChecklistSnapshot(before),
        after: toChecklistSnapshot(after),
      },
    };
  }

  /**
   * Drivers file for themselves; office roles name the driver. Locks the driver
   * before the vehicle, the order assignment changes use. NO KEY lets fuel and
   * job order creates, which lock the vehicle first, still reference the driver.
   */
  private async resolveDriver(
    tx: Tx,
    requested: string | undefined,
  ): Promise<string> {
    const { user } = this.session();
    const own = user.role === 'DRIVER' ? user.driverId : null;
    const driverId = own ?? requested;
    if (!driverId) throw invalid('driverId', 'Choose a driver.');
    await tx.$queryRaw`SELECT id FROM drivers WHERE id = ${driverId}::uuid FOR NO KEY UPDATE`;
    if (own) return own;
    const driver = await tx.driver.findUnique({
      where: { id: driverId },
      select: { isActive: true },
    });
    if (!driver) throw invalid('driverId', 'Choose a driver from the list.');
    if (!driver.isActive) {
      throw new ApiException(422, 'INACTIVE_REFERENCE', {
        message: 'Choose an active driver.',
        details: [{ field: 'driverId', message: 'Choose an active driver.' }],
      });
    }
    return driverId;
  }

  /** AC-27.1, AC-27.1a: the assigned vehicle, or an eligible one without an assignment. */
  private async checkVehicle(
    tx: Tx,
    vehicleId: string,
    driverId: string,
  ): Promise<void> {
    const trip = await this.vehicles.lockForTrip(tx, vehicleId);
    if (!trip) throw invalid('vehicleId', 'Choose a vehicle from the list.');
    const assignedId = await currentVehicleId(tx, driverId);
    const isAllowed = assignedId
      ? assignedId === vehicleId
      : trip.isTripEligible;
    if (!isAllowed) {
      throw new ApiException(422, 'VEHICLE_NOT_ALLOWED_FOR_DRIVER', {
        message: assignedId
          ? 'This driver can only file for their assigned vehicle.'
          : "This vehicle isn't available for a trip.",
      });
    }
  }

  private async toView(
    client: Tx,
    record: ChecklistRecord,
  ): Promise<ChecklistView> {
    const orders = await client.checklist
      .findUniqueOrThrow({ where: { id: record.id } })
      .jobOrders({ orderBy: { createdAt: 'asc' }, select: { id: true } });
    return toChecklistView(record, {
      now: this.clock(),
      jobOrderIds: orders.map(({ id }) => id),
      canUpdate: this.ability().can('update', subject('Checklist', record)),
    });
  }

  /** For a job order made from a checklist (AC-29.2): its vehicle, when the user can read it. */
  async findForJobOrder(
    tx: Tx,
    checklistId: string,
  ): Promise<{ vehicleId: string } | null> {
    return tx.checklist.findFirst({
      where: { AND: [this.readScope(), { id: checklistId }] },
      select: { vehicleId: true },
    });
  }

  private readScope(): Prisma.ChecklistWhereInput {
    return accessibleBy(this.ability(), 'read').ofType('Checklist');
  }

  private session(): AuthSession {
    return this.cls.get<AuthSession>(REQUEST_SESSION);
  }

  private ability(): AppAbility {
    return this.cls.get<AppAbility>(REQUEST_ABILITY);
  }
}

function listWhere(
  query: ListChecklistsQuery,
  now: Date,
): Prisma.ChecklistWhereInput {
  const overdue: Prisma.ChecklistWhereInput = {
    status: 'OPEN',
    startedAt: { lt: new Date(now.getTime() - OVERDUE_AFTER_MS) },
  };
  return {
    vehicleId: query.vehicleId,
    driverId: query.driverId,
    status: query.status,
    hasIssues: query.hasIssues,
    ...(query.overdue !== undefined && {
      AND: [query.overdue ? overdue : { NOT: overdue }],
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

async function currentVehicleId(
  client: Tx,
  driverId: string,
): Promise<string | null> {
  const assignment = await client.assignment.findFirst({
    where: { driverId, endedAt: null },
    select: { vehicleId: true },
  });
  return assignment?.vehicleId ?? null;
}

/** The highest reading on each vehicle's checklists: what a new odometer in may not go below (AC-27.4). */
async function lastReadings(
  client: Tx,
  vehicleIds: string[],
  earlier?: EarlierTrips,
): Promise<Map<string, Prisma.Decimal>> {
  if (!vehicleIds.length) return new Map();
  const groups = await client.checklist.groupBy({
    by: ['vehicleId'],
    where: {
      vehicleId: { in: vehicleIds },
      id: earlier && { not: earlier.exceptId },
      startedAt: earlier && { lt: earlier.startedBefore },
    },
    _max: { odometerIn: true, odometerOut: true },
  });
  return new Map(
    groups.flatMap(({ vehicleId, _max }) => {
      const { odometerIn, odometerOut } = _max;
      const highest =
        odometerOut && (!odometerIn || odometerOut.gt(odometerIn))
          ? odometerOut
          : odometerIn;
      return highest ? [[vehicleId, highest] as const] : [];
    }),
  );
}

/** AC-27.3, AC-27.5: points to the open checklist only when the caller can read it. */
async function assertNoOpenChecklist(
  tx: Tx,
  vehicleId: string,
  driverId: string,
  ability: AppAbility,
): Promise<void> {
  const select = {
    id: true,
    driverId: true,
    vehicle: { select: { plateNumber: true } },
  } as const;
  const onVehicle = await tx.checklist.findFirst({
    where: { vehicleId, status: 'OPEN' },
    select,
  });
  const open =
    onVehicle ??
    (await tx.checklist.findFirst({
      where: { driverId, status: 'OPEN' },
      select,
    }));
  if (!open) return;
  if (!ability.can('read', subject('Checklist', open)))
    throw new ApiException(422, 'CHECKLIST_OPEN_EXISTS', {
      message:
        "Another driver's trip on this vehicle is still open. Ask the motorpool to complete it.",
    });
  throw new ApiException(422, 'CHECKLIST_OPEN_EXISTS', {
    message: onVehicle
      ? 'This vehicle already has an open checklist. Complete it first.'
      : `This driver already has an open trip on ${open.vehicle.plateNumber}. End it first.`,
    details: [{ field: 'openChecklistId', message: open.id }],
  });
}

/** AC-27.4: a new trip compares with every checklist; a correction with the trips before it. */
async function assertOdometerIn(
  tx: Tx,
  vehicleId: string,
  odometerIn: Prisma.Decimal,
  earlier?: EarlierTrips,
  field: 'startedAt' | 'odometerIn' = 'odometerIn',
): Promise<void> {
  const last = (await lastReadings(tx, [vehicleId], earlier)).get(vehicleId);
  if (!last || odometerIn.gte(last)) return;
  throw new ApiException(422, 'ODOMETER_BELOW_PREVIOUS', {
    message: `The last odometer out is ${kmFormat.format(last.toNumber())} km.`,
    details: [
      {
        field,
        message:
          field === 'startedAt'
            ? 'Choose a start that keeps this reading at or above the earlier readings.'
            : 'Enter at least the last odometer out.',
      },
    ],
  });
}

/** AC-30.4: a corrected reading can't pass the start of a later trip, or the vehicle's next trip is refused. */
async function assertNotAboveLater(
  tx: Tx,
  vehicleId: string,
  reading: Prisma.Decimal,
  later: {
    startedAfter: Date;
    exceptId: string;
    field: 'odometerIn' | 'odometerOut';
  },
): Promise<void> {
  const next = await tx.checklist.findFirst({
    where: {
      vehicleId,
      id: { not: later.exceptId },
      startedAt: { gt: later.startedAfter },
      odometerIn: { lt: reading },
    },
    orderBy: { odometerIn: 'asc' },
    select: { odometerIn: true, startedAt: true },
  });
  if (!next) return;
  const km = kmFormat.format(next.odometerIn.toNumber());
  const start = tripStartFormat.format(next.startedAt);
  throw new ApiException(422, 'ODOMETER_ABOVE_NEXT', {
    message: `A later trip, started ${start}, has an odometer in of ${km} km.`,
    details: [
      {
        field: later.field,
        message: `Enter at most ${km} km, or first correct the trip started ${start}.`,
      },
    ],
  });
}

/** AC-28.2: the odometer out can't be below the odometer in. */
function assertOutNotBelowIn(
  odometerIn: Prisma.Decimal,
  odometerOut: Prisma.Decimal,
): void {
  if (odometerOut.gte(odometerIn)) return;
  throw new ApiException(422, 'ODOMETER_OUT_BELOW_IN', {
    message: `The odometer out can't be below the odometer in, ${kmFormat.format(odometerIn.toNumber())} km.`,
    details: [
      { field: 'odometerOut', message: 'Enter at least the odometer in.' },
    ],
  });
}

/** AC-28.3, AC-28.4: over 1,000 km is confirmed; over 10,000 km is refused. */
function assertDistance(
  distance: Prisma.Decimal,
  confirmWarnings: readonly WarningCode[],
): void {
  if (isTripTooLong(distance)) {
    const message =
      'This trip is over 10,000 km. Check both odometer readings.';
    throw new ApiException(422, 'TRIP_DISTANCE_TOO_HIGH', {
      message,
      details: [{ field: 'odometerOut', message }],
    });
  }
  const warning = tripDistanceWarning(distance);
  assertConfirmed(warning ? [warning] : [], confirmWarnings);
}
