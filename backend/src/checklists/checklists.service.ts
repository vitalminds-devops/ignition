import { ForbiddenError, subject } from '@casl/ability';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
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
import type { Paginated } from '#src/common/schemas.js';
import { FilesService } from '#src/files/files.service.js';
import { Prisma, PrismaClient } from '#src/generated/prisma/client.js';
import { assertLookupReferences } from '#src/lookups/lookup-references.js';
import { VehiclesService } from '#src/vehicles/vehicles.service.js';
import type { VehicleRef } from '#src/vehicles/vehicles.service.js';
import {
  checklistSelect,
  checklistSummarySelect,
  hasIssues,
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
  CreateChecklistInput,
  ListChecklistsQuery,
} from './checklists.schemas.js';

type Tx = Prisma.TransactionClient;
const DAY_MS = 86_400_000;
const kmFormat = new Intl.NumberFormat('en-PH', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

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
      AND: [this.readScope(), listWhere(query)],
    };
    const direction = query.sort === 'startedAt:asc' ? 'asc' : 'desc';
    const [records, totalItems] = await Promise.all([
      this.prisma.checklist.findMany({
        where,
        orderBy: [{ startedAt: direction }, { id: direction }],
        select: checklistSummarySelect,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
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
    const driverId = await this.resolveDriver(tx, input.driverId);
    ForbiddenError.from(this.ability()).throwUnlessCan(
      'create',
      subject('Checklist', { driverId }),
    );
    // The vehicle lock serializes creates, so the open check below can't race (BR-27).
    await this.checkVehicle(tx, input.vehicleId, driverId);
    await assertLookupReferences(tx, [
      { field: 'originSiteId', type: 'SITE_AREA', id: input.originSiteId },
      {
        field: 'destinationSiteId',
        type: 'SITE_AREA',
        id: input.destinationSiteId,
      },
    ]);
    await assertNoOpenChecklist(tx, input.vehicleId);
    await assertOdometerIn(tx, input.vehicleId, input.odometerIn);
    await this.files.lockForAttachment(
      tx,
      input.odometerInPhotoId,
      'ODOMETER_PHOTO',
      user.id,
    );
    const { inspection, tools, driverId: _driverId, ...fields } = input;
    const record = await tx.checklist.create({
      data: {
        ...fields,
        ...inspection,
        driverId,
        hasIssues: hasIssues(inspection),
        createdById: user.id,
        toolLines: {
          create: tools.map((tool, index) => ({ ...tool, lineNo: index + 1 })),
        },
      },
      select: checklistSelect,
    });
    return {
      value: await this.toView(tx, record),
      audit: {
        entityType: 'Checklist',
        entityId: record.id,
        actorId: user.id,
        after: toChecklistSnapshot(record),
      },
    };
  }

  /** Drivers file for themselves; office roles name the driver. */
  private async resolveDriver(
    tx: Tx,
    requested: string | undefined,
  ): Promise<string> {
    const { user } = this.session();
    if (user.role === 'DRIVER' && user.driverId) return user.driverId;
    if (!requested) throw invalid('driverId', 'Choose a driver.');
    const driver = await tx.driver.findUnique({
      where: { id: requested },
      select: { isActive: true },
    });
    if (!driver) throw invalid('driverId', 'Choose a driver from the list.');
    if (!driver.isActive) {
      throw new ApiException(422, 'INACTIVE_REFERENCE', {
        message: 'Choose an active driver.',
        details: [{ field: 'driverId', message: 'Choose an active driver.' }],
      });
    }
    return requested;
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
    const orders = await client.jobOrder.findMany({
      where: { sourceChecklistId: record.id },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    return toChecklistView(record, {
      now: this.clock(),
      jobOrderIds: orders.map(({ id }) => id),
      canUpdate: this.ability().can('update', subject('Checklist', record)),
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

function listWhere(query: ListChecklistsQuery): Prisma.ChecklistWhereInput {
  return {
    vehicleId: query.vehicleId,
    driverId: query.driverId,
    status: query.status,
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
): Promise<Map<string, Prisma.Decimal>> {
  if (!vehicleIds.length) return new Map();
  const groups = await client.checklist.groupBy({
    by: ['vehicleId'],
    where: { vehicleId: { in: vehicleIds } },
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

async function assertNoOpenChecklist(tx: Tx, vehicleId: string): Promise<void> {
  const open = await tx.checklist.findFirst({
    where: { vehicleId, status: 'OPEN' },
    select: { id: true },
  });
  if (!open) return;
  throw new ApiException(422, 'CHECKLIST_OPEN_EXISTS', {
    message: 'This vehicle already has an open checklist. Complete it first.',
    details: [{ field: 'openChecklistId', message: open.id }],
  });
}

async function assertOdometerIn(
  tx: Tx,
  vehicleId: string,
  odometerIn: string,
): Promise<void> {
  const last = (await lastReadings(tx, [vehicleId])).get(vehicleId);
  if (!last || new Prisma.Decimal(odometerIn).gte(last)) return;
  throw new ApiException(422, 'ODOMETER_BELOW_PREVIOUS', {
    message: `The last odometer out is ${kmFormat.format(last.toNumber())} km.`,
    details: [
      { field: 'odometerIn', message: 'Enter at least the last odometer out.' },
    ],
  });
}
