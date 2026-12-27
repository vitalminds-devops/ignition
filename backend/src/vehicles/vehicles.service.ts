import { ForbiddenError, subject } from '@casl/ability';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { findPage } from '#src/common/pagination.js';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { AuditService } from '#src/audit/audit.service.js';
import type { HistoryEntry } from '#src/audit/history.js';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import { accessibleBy } from '#src/authz/casl-prisma.js';
import type { AppAbility } from '#src/authz/casl-prisma.js';
import { REQUEST_ABILITY } from '#src/authz/policies.guard.js';
import { ApiException } from '#src/common/api-error.js';
import { invalidField } from '#src/common/field-error.js';
import { CLOCK } from '#src/common/clock.js';
import type { Clock } from '#src/common/clock.js';
import { rangeOrMonth } from '#src/common/date-range.js';
import { manilaDate } from '#src/compliance/compliance-status.js';
import { fromDay } from '#src/compliance/compliance-view.js';
import { summarizeFuel } from './fuel-summary.js';
import type { FuelSummary } from './fuel-summary.js';
import type { Paginated } from '#src/common/schemas.js';
import { Prisma, PrismaClient } from '#src/generated/prisma/client.js';
import type {
  DerivedVehicleStatus,
  VehicleOwnership,
} from '#src/generated/prisma/enums.js';
import { LookupsService } from '#src/lookups/lookups.service.js';
import type { LookupReference } from '#src/lookups/lookup-references.js';
import { VehicleActivityRegistry } from './vehicle-activity.registry.js';
import {
  NO_COMPLIANCE,
  VehicleComplianceRegistry,
} from './vehicle-compliance.registry.js';
import type { InitialPeriod } from './vehicle-compliance.registry.js';
import { deriveStatus, toPlateKey } from './vehicle-status.js';
import { checkedKey, PLATE_KEY_LIMIT } from '#src/common/normalized-key.js';
import {
  toAuditSnapshot,
  toVehicleView,
  vehicleSelect,
} from './vehicle-view.js';
import type { VehicleRecord, VehicleView } from './vehicle-view.js';
import {
  COMPANY_FIELDS,
  OWNER_FIELDS,
  TOP_LOAD_COMPANY_ONLY,
} from './vehicles.schemas.js';
import type {
  CreateVehicleInput,
  HistoryQuery,
  ListVehiclesQuery,
  SetManualStatusInput,
  SummaryQuery,
  UpdateVehicleInput,
} from './vehicles.schemas.js';
import { vehicleListOrder, vehicleListWhere } from './vehicle-list.js';

type Tx = Prisma.TransactionClient;

const vehicleRefSelect = {
  id: true,
  plateNumber: true,
  brand: true,
  model: true,
} as const satisfies Prisma.VehicleSelect;

export type VehicleRef = Prisma.VehicleGetPayload<{
  select: typeof vehicleRefSelect;
}>;

// AC-27.1a: Company vehicles can be picked unless Disposed or Out of service.
const tripEligibleWhere: Prisma.VehicleWhereInput = {
  ownership: 'COMPANY',
  OR: [
    { manualStatus: null },
    { manualStatus: { notIn: ['DISPOSED', 'OUT_OF_SERVICE'] } },
  ],
};

@Injectable()
export class VehiclesService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly cls: ClsService,
    private readonly audit: AuditService,
    private readonly lookups: LookupsService,
    private readonly activity: VehicleActivityRegistry,
    private readonly compliance: VehicleComplianceRegistry,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async list(query: ListVehiclesQuery): Promise<Paginated<VehicleView>> {
    const { page, pageSize } = query;
    const where = { AND: [this.readScope(), vehicleListWhere(query)] };
    if (query.compliance) return this.listByCompliance(query, where);
    const [records, totalItems] = await Promise.all([
      findPage(page, pageSize, (offset) =>
        this.prisma.vehicle.findMany({
          where,
          orderBy: vehicleListOrder(query.sort),
          select: vehicleSelect,
          skip: offset,
          take: pageSize,
        }),
      ),
      this.prisma.vehicle.count({ where }),
    ]);
    return {
      items: await this.toViews(records, this.prisma),
      meta: pageMeta(page, pageSize, totalItems),
    };
  }

  // shortcut: compliance is computed, not stored (BR-08), so this filter loads every matching id; fine for a fleet of hundreds, move to SQL if it grows to thousands.
  private async listByCompliance(
    query: ListVehiclesQuery,
    where: Prisma.VehicleWhereInput,
  ): Promise<Paginated<VehicleView>> {
    const { page, pageSize } = query;
    const ids = await this.prisma.vehicle.findMany({
      where,
      orderBy: vehicleListOrder(query.sort),
      select: { id: true, ownership: true },
    });
    const compliance = await this.compliance.getCompliance(
      ids.map(({ id }) => id),
      this.prisma,
    );
    const matching = ids
      .filter(({ ownership }) => ownership === 'COMPANY')
      .filter(
        ({ id }) =>
          (compliance.get(id) ?? NO_COMPLIANCE).overall === query.compliance,
      )
      .map(({ id }) => id);
    const pageIds = matching.slice((page - 1) * pageSize, page * pageSize);
    const records = await this.prisma.vehicle.findMany({
      where: { id: { in: pageIds } },
      select: vehicleSelect,
    });
    const byId = new Map(records.map((record) => [record.id, record]));
    return {
      items: pageIds.flatMap((id) => {
        const record = byId.get(id);
        return record ? [toVehicleView(record, compliance)] : [];
      }),
      meta: pageMeta(page, pageSize, matching.length),
    };
  }

  async get(vehicleId: string): Promise<VehicleView> {
    const record = await this.findReadable(this.prisma, vehicleId);
    const [view] = await this.toViews([record], this.prisma);
    return view;
  }

  async history(
    vehicleId: string,
    query: HistoryQuery,
  ): Promise<Paginated<HistoryEntry>> {
    await this.findReadable(this.prisma, vehicleId);
    return this.audit.listHistory('Vehicle', vehicleId, query);
  }

  /** AC-06.2, AC-06.3: fuel and maintenance totals for the requested date range. */
  async summary(
    vehicleId: string,
    query: SummaryQuery,
  ): Promise<VehicleSummary> {
    await this.findReadable(this.prisma, vehicleId);
    const { from, to } = rangeOrMonth(query, manilaDate(this.clock()));
    const fillSelect = {
      odometer: true,
      liters: true,
      actualAmount: true,
    } as const;
    const [before, inRange, maintenance] = await Promise.all([
      from
        ? this.prisma.fuelEntry.findFirst({
            where: { vehicleId, purchaseDate: { lt: fromDay(from) } },
            orderBy: [{ purchaseDate: 'desc' }, { createdAt: 'desc' }],
            select: fillSelect,
          })
        : null,
      this.prisma.fuelEntry.findMany({
        where: {
          vehicleId,
          purchaseDate: {
            gte: from ? fromDay(from) : undefined,
            lte: to ? fromDay(to) : undefined,
          },
        },
        orderBy: [{ purchaseDate: 'asc' }, { createdAt: 'asc' }],
        select: fillSelect,
      }),
      this.prisma.jobOrder.aggregate({
        where: {
          vehicleId,
          status: { not: 'CANCELLED' },
          dateRequested: {
            gte: from ? fromDay(from) : undefined,
            lte: to ? fromDay(to) : undefined,
          },
        },
        _count: true,
        _sum: { totalCost: true },
      }),
    ]);
    const fuel = summarizeFuel(before, inRange);
    return {
      from: from ?? null,
      to: to ?? null,
      fuel: { ...fuel, spend: { amount: fuel.spend, currency: 'PHP' } },
      maintenance: {
        jobOrders: maintenance._count,
        totalCost: {
          amount: maintenance._sum.totalCost?.toFixed(2) ?? '0.00',
          currency: 'PHP',
        },
      },
    };
  }

  async create({
    initialPeriods = [],
    ...input
  }: CreateVehicleInput & {
    initialPeriods?: InitialPeriod[];
  }): Promise<AuditedResult<VehicleView>> {
    const tx = this.audit.getTransaction();
    const plateKey = checkedKey(
      toPlateKey(input.plateNumber),
      'plateNumber',
      PLATE_KEY_LIMIT,
    );
    await assertPlateFree(tx, plateKey);
    await this.lookups.assertReferences(tx, lookupReferences(input));
    const record = await savePlate(() =>
      tx.vehicle.create({
        data: { ...input, plateKey },
        select: vehicleSelect,
      }),
    );
    // Saved in the same transaction: the vehicle and its first periods, or nothing (AC-04.4).
    await this.compliance.createInitialPeriods(record.id, initialPeriods, tx);
    return this.audited(record);
  }

  async update(
    vehicleId: string,
    input: UpdateVehicleInput,
  ): Promise<AuditedResult<VehicleView>> {
    const tx = this.audit.getTransaction();
    const before = await this.loadForChange(tx, vehicleId);
    assertOwnershipFields(before, input);
    // BR-40
    if (
      before.ownership === 'PERSONAL' &&
      input.hasTopLoad &&
      !before.hasTopLoad
    )
      throw invalidField('hasTopLoad', TOP_LOAD_COMPANY_ONLY);
    const plateKey =
      input.plateNumber === undefined ||
      input.plateNumber === before.plateNumber
        ? undefined
        : checkedKey(
            toPlateKey(input.plateNumber),
            'plateNumber',
            PLATE_KEY_LIMIT,
          );
    if (plateKey) await assertPlateFree(tx, plateKey, vehicleId);
    await this.lookups.assertReferences(
      tx,
      lookupReferences({ ...input, ownership: before.ownership }, before),
    );
    const after = await savePlate(() =>
      tx.vehicle.update({
        where: { id: vehicleId },
        data: { ...input, plateKey },
        select: vehicleSelect,
      }),
    );
    return this.audited(after, before);
  }

  async setManualStatus(
    vehicleId: string,
    { status, reason }: SetManualStatusInput,
  ): Promise<AuditedResult<VehicleView>> {
    const tx = this.audit.getTransaction();
    const before = await this.loadForChange(tx, vehicleId);
    if (before.ownership !== 'COMPANY') {
      throw new ApiException(422, 'VEHICLE_NOT_COMPANY', {
        message: 'Only Company vehicles have a status.',
      });
    }
    if (status === 'DISPOSED') await this.assertNoOpenWork(tx, vehicleId);
    await tx.vehicle.update({
      where: { id: vehicleId },
      data: {
        manualStatus: status,
        manualStatusReason: reason,
        manualStatusSetAt: new Date(),
      },
    });
    return this.audited(
      await this.recalculateStatus(vehicleId, tx, { auditAction: null }),
      before,
    );
  }

  async clearManualStatus(
    vehicleId: string,
  ): Promise<AuditedResult<VehicleView>> {
    const tx = this.audit.getTransaction();
    const before = await this.loadForChange(tx, vehicleId);
    await tx.vehicle.update({
      where: { id: vehicleId },
      data: {
        manualStatus: null,
        manualStatusReason: null,
        manualStatusSetAt: null,
      },
    });
    return this.audited(
      await this.recalculateStatus(vehicleId, tx, { auditAction: null }),
      before,
    );
  }

  /** The one place `derivedStatus` changes; call it in the same transaction as the change (BR-07). */
  async recalculateStatus(
    vehicleId: string,
    tx: Tx,
    {
      lockedStatus,
      auditAction = 'vehicle.derived_status_changed',
    }: {
      lockedStatus?: DerivedVehicleStatus;
      auditAction?:
        'vehicle.derived_status_changed' | 'vehicle.status_drift' | null;
    } = {},
  ): Promise<VehicleRecord> {
    const storedStatus =
      lockedStatus ??
      (
        await tx.$queryRaw<{ derivedStatus: DerivedVehicleStatus }[]>`
      SELECT derived_status AS "derivedStatus" FROM vehicles WHERE id = ${vehicleId}::uuid FOR UPDATE
    `
      ).at(0)?.derivedStatus;
    if (!storedStatus) throw new NotFoundException('Vehicle not found.');
    const activity = await this.activity.getActivity(vehicleId, tx);
    const derivedStatus = deriveStatus(activity);
    if (derivedStatus === storedStatus)
      return tx.vehicle.findUniqueOrThrow({
        where: { id: vehicleId },
        select: vehicleSelect,
      });
    const updated = await tx.vehicle.update({
      where: { id: vehicleId },
      data: { derivedStatus },
      select: vehicleSelect,
    });
    if (auditAction)
      await this.audit.record(tx, {
        action: auditAction,
        entityType: 'Vehicle',
        entityId: vehicleId,
        actorId: this.cls.get<AuthSession | undefined>(REQUEST_SESSION)?.user
          .id,
        before: { derivedStatus: storedStatus },
        after: { derivedStatus },
      });
    return updated;
  }

  async getLatestOdometer(
    vehicleId: string,
    tx: Tx = this.prisma,
    excludeJobOrderId?: string,
  ): Promise<Prisma.Decimal | null> {
    const [fuel, orders, checklists] = await Promise.all([
      tx.fuelEntry.aggregate({
        where: { vehicleId },
        _max: { odometer: true },
      }),
      tx.jobOrder.aggregate({
        where: {
          vehicleId,
          id: excludeJobOrderId ? { not: excludeJobOrderId } : undefined,
        },
        _max: { odometer: true },
      }),
      tx.checklist.aggregate({
        where: { vehicleId },
        _max: { odometerIn: true, odometerOut: true },
      }),
    ]);
    return [
      fuel._max.odometer,
      orders._max.odometer,
      checklists._max.odometerIn,
      checklists._max.odometerOut,
    ].reduce<Prisma.Decimal | null>(
      (highest, reading) =>
        reading && (!highest || reading.gt(highest)) ? reading : highest,
      null,
    );
  }

  /** AC-27.1a: the vehicles a driver without an assignment may take on a trip. */
  listTripVehicles(tx: Tx = this.prisma): Promise<VehicleRef[]> {
    return tx.vehicle.findMany({
      where: tripEligibleWhere,
      orderBy: [{ plateNumber: 'asc' }, { id: 'asc' }],
      select: vehicleRefSelect,
    });
  }

  /**
   * Locks a vehicle for a new trip checklist in `tx`, whether or not the user
   * can read it; null when it doesn't exist.
   */
  async lockForTrip(
    tx: Tx,
    vehicleId: string,
  ): Promise<{ vehicle: VehicleRef; isTripEligible: boolean } | null> {
    await tx.$queryRaw`SELECT id FROM vehicles WHERE id = ${vehicleId}::uuid FOR UPDATE`;
    const [vehicle, eligible] = await Promise.all([
      tx.vehicle.findUnique({
        where: { id: vehicleId },
        select: { ...vehicleRefSelect, ownership: true },
      }),
      tx.vehicle.count({
        where: { AND: [tripEligibleWhere, { id: vehicleId }] },
      }),
    ]);
    if (!vehicle) return null;
    const { ownership, ...ref } = vehicle;
    assertCompany(ownership);
    return { vehicle: ref, isTripEligible: eligible > 0 };
  }

  /** The car wash picker exposes only eligible vehicle references (AC-31.1). */
  async listWashVehicleOptions(
    query: Pick<ListVehiclesQuery, 'page' | 'pageSize' | 'q'>,
  ): Promise<Paginated<VehicleRef>> {
    const { page, pageSize } = query;
    const where = vehicleListWhere({
      ...query,
      ownership: 'COMPANY',
      isDisposed: false,
      sort: 'plateNumber:asc',
    });
    const [items, totalItems] = await Promise.all([
      findPage(page, pageSize, (offset) =>
        this.prisma.vehicle.findMany({
          where,
          select: vehicleRefSelect,
          orderBy: [{ plateNumber: 'asc' }, { id: 'asc' }],
          skip: offset,
          take: pageSize,
        }),
      ),
      this.prisma.vehicle.count({ where }),
    ]);
    return {
      items,
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / pageSize),
      },
    };
  }

  /**
   * For records a user may attach to a vehicle they can't read, such as car
   * washes: a Company vehicle that isn't Disposed (BR-07a, AC-07.5).
   */
  async assertCompanyInService(tx: Tx, vehicleId: string): Promise<void> {
    const vehicle = await tx.vehicle.findUnique({
      where: { id: vehicleId },
      select: { ownership: true },
    });
    if (!vehicle) {
      throw new ApiException(400, 'VALIDATION_FAILED', {
        message: 'Some fields are invalid.',
        details: [
          { field: 'vehicleId', message: 'Choose a vehicle from the list.' },
        ],
      });
    }
    assertCompany(vehicle.ownership);
    await this.assertNotDisposed(vehicleId, tx);
  }

  /** For modules that start new work on a vehicle (AC-07.5). */
  async assertNotDisposed(vehicleId: string, tx: Tx): Promise<void> {
    const vehicle = await tx.vehicle.findUnique({
      where: { id: vehicleId },
      select: { manualStatus: true },
    });
    if (vehicle?.manualStatus === 'DISPOSED') {
      throw new ApiException(422, 'VEHICLE_DISPOSED', {
        message: 'This vehicle is Disposed.',
      });
    }
  }

  private async assertNoOpenWork(tx: Tx, vehicleId: string): Promise<void> {
    const { hasCurrentDriver, hasOpenJobOrders, hasOpenTrip } =
      await this.activity.getActivity(vehicleId, tx);
    if (hasCurrentDriver || hasOpenJobOrders || hasOpenTrip) {
      throw new ApiException(422, 'VEHICLE_HAS_OPEN_WORK', {
        message:
          "Can't dispose a vehicle with a current driver, an open job order, or an open trip.",
      });
    }
  }

  /** Locks a vehicle the user can see, for modules that add work to it in `tx`. */
  async lockReadable(tx: Tx, vehicleId: string): Promise<VehicleRecord> {
    await tx.$queryRaw`SELECT id FROM vehicles WHERE id = ${vehicleId}::uuid FOR UPDATE`;
    return this.findReadable(tx, vehicleId);
  }

  private async loadForChange(
    tx: Tx,
    vehicleId: string,
  ): Promise<VehicleRecord> {
    // Serializes status changes so recalculation reads settled activity.
    await tx.$queryRaw`SELECT id FROM vehicles WHERE id = ${vehicleId}::uuid FOR UPDATE`;
    const record = await this.findReadable(tx, vehicleId);
    ForbiddenError.from(this.ability()).throwUnlessCan(
      'update',
      subject('Vehicle', record),
    );
    return record;
  }

  private async findReadable(
    client: Tx,
    vehicleId: string,
  ): Promise<VehicleRecord> {
    const record = await client.vehicle.findFirst({
      where: { AND: [this.readScope(), { id: vehicleId }] },
      select: vehicleSelect,
    });
    if (!record) throw new NotFoundException();
    return record;
  }

  private async toViews(
    records: VehicleRecord[],
    client: Tx,
  ): Promise<VehicleView[]> {
    const compliance = await this.compliance.getCompliance(
      records
        .filter(({ ownership }) => ownership === 'COMPANY')
        .map(({ id }) => id),
      client,
    );
    return records.map((record) => toVehicleView(record, compliance));
  }

  private async audited(
    after: VehicleRecord,
    before?: VehicleRecord,
  ): Promise<AuditedResult<VehicleView>> {
    const [value] = await this.toViews([after], this.audit.getTransaction());
    return {
      value: value,
      audit: {
        entityType: 'Vehicle',
        entityId: after.id,
        actorId: this.cls.get<AuthSession>(REQUEST_SESSION).user.id,
        before: before && toAuditSnapshot(before),
        after: toAuditSnapshot(after),
      },
    };
  }

  private readScope(): Prisma.VehicleWhereInput {
    return accessibleBy(this.ability(), 'read').ofType('Vehicle');
  }

  private ability(): AppAbility {
    return this.cls.get<AppAbility>(REQUEST_ABILITY);
  }
}

function pageMeta(page: number, pageSize: number, totalItems: number) {
  return {
    page,
    pageSize,
    totalItems,
    totalPages: Math.ceil(totalItems / pageSize),
  };
}

function lookupReferences(
  input: Partial<Record<string, unknown>> & { ownership: string },
  before?: VehicleRecord,
): LookupReference[] {
  const id = (field: string) => input[field] as string | null | undefined;
  if (input.ownership === 'PERSONAL') {
    return [
      {
        field: 'ownerDepartmentId',
        type: 'DEPARTMENT',
        id: id('ownerDepartmentId'),
        currentId: before?.ownerDepartment?.id,
      },
    ];
  }
  return [
    {
      field: 'companyId',
      type: 'VEHICLE_COMPANY',
      id: id('companyId'),
      currentId: before?.company?.id,
    },
    {
      field: 'categoryId',
      type: 'VEHICLE_CATEGORY',
      id: id('categoryId'),
      currentId: before?.category?.id,
    },
    {
      field: 'partnerId',
      type: 'PARTNER',
      id: id('partnerId'),
      currentId: before?.partner?.id,
    },
  ];
}

function assertOwnershipFields(
  before: VehicleRecord,
  input: UpdateVehicleInput,
): void {
  const foreign =
    before.ownership === 'COMPANY' ? OWNER_FIELDS : COMPANY_FIELDS;
  const fields = foreign.filter((field) => field in input);
  if (!fields.length) return;
  throw new ApiException(400, 'VALIDATION_FAILED', {
    message: 'Some fields are invalid.',
    details: fields.map((field) => ({
      field,
      message:
        before.ownership === 'COMPANY'
          ? 'Company vehicles have no owner fields.'
          : 'Personal vehicles have no company fields.',
    })),
  });
}

async function assertPlateFree(
  tx: Tx,
  plateKey: string,
  exceptId?: string,
): Promise<void> {
  const taken = await tx.vehicle.findFirst({
    where: { plateKey, id: exceptId ? { not: exceptId } : undefined },
    select: { plateNumber: true, brand: true, model: true },
  });
  if (taken)
    throw plateTaken(`${taken.plateNumber} (${taken.brand} ${taken.model})`);
}

function plateTaken(vehicle: string): ApiException {
  const message = 'Plate number already registered to ' + vehicle;
  return new ApiException(409, 'CONFLICT', {
    message,
    details: [{ field: 'plateNumber', message }],
  });
}

async function savePlate(
  write: () => Promise<VehicleRecord>,
): Promise<VehicleRecord> {
  try {
    return await write();
  } catch (error) {
    // A concurrent save took the plate between the check and the write.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    )
      throw plateTaken('another vehicle');
    throw error;
  }
}

interface Money {
  amount: string;
  currency: 'PHP';
}

export interface VehicleSummary {
  from: string | null;
  to: string | null;
  fuel: Omit<FuelSummary, 'spend'> & { spend: Money };
  maintenance: { jobOrders: number; totalCost: Money };
}

/** BR-07a: Personal vehicles appear only in fuel usage. */
function assertCompany(ownership: VehicleOwnership): void {
  if (ownership === 'COMPANY') return;
  throw new ApiException(422, 'VEHICLE_NOT_COMPANY', {
    message: 'Choose a company vehicle.',
  });
}
