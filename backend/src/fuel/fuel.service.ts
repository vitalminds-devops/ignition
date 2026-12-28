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
import type { Warning } from '#src/common/confirmations.js';
import { rangeOrMonth } from '#src/common/date-range.js';
import {
  assertDayAtMost,
  invalidField as invalid,
} from '#src/common/field-error.js';
import type { Paginated } from '#src/common/schemas.js';
import { manilaDate } from '#src/compliance/compliance-status.js';
import { fromDay, toDay } from '#src/compliance/compliance-view.js';
import { Prisma, PrismaClient } from '#src/generated/prisma/client.js';
import type { FuelConsumerType } from '#src/generated/prisma/enums.js';
import { assertLookupReferences } from '#src/lookups/lookup-references.js';
import { VehiclesService } from '#src/vehicles/vehicles.service.js';
import { amountWarnings, odometerProblems } from './fuel-rules.js';
import type { FuelAmounts, Reading } from './fuel-rules.js';
import {
  fuelEntrySelect,
  toFuelEntryView,
  toFuelSnapshot,
  toMoney,
} from './fuel-view.js';
import type { FuelEntryRecord, FuelEntryView, Money } from './fuel-view.js';
import type {
  CreateFuelEntryInput,
  ListFuelEntriesQuery,
  UpdateFuelEntryInput,
} from './fuel.schemas.js';

type Tx = Prisma.TransactionClient;
type Where = Prisma.FuelEntryWhereInput;

/** The fields that decide a fuel entry's consumer and odometer, after an edit is applied. */
interface Consumer {
  consumerType: FuelConsumerType;
  vehicleId: string | null;
  containerId: string | null;
  odometer: string | null;
  purchaseDate: string;
}

export interface FuelTotals {
  liters: string;
  poAmount: Money;
  actualAmount: Money;
}

export type FuelPage = Paginated<FuelEntryView> & {
  meta: Paginated<FuelEntryView>['meta'] & { totals: FuelTotals };
};

@Injectable()
export class FuelService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly cls: ClsService,
    private readonly audit: AuditService,
    private readonly vehicles: VehiclesService,
  ) {}

  /** AC-16.1: filtered entries, newest first by default, with totals for every match. */
  async list(query: ListFuelEntriesQuery): Promise<FuelPage> {
    const { page, pageSize } = query;
    const where: Where = {
      AND: [this.readScope(), listWhere(query, manilaDate(this.clock()))],
    };
    const [records, totalItems, sums] = await Promise.all([
      findPage(page, pageSize, (offset) =>
        this.prisma.fuelEntry.findMany({
          where,
          orderBy: listOrder(query.sort),
          select: fuelEntrySelect,
          skip: offset,
          take: pageSize,
        }),
      ),
      this.prisma.fuelEntry.count({ where }),
      this.prisma.fuelEntry.aggregate({
        where,
        _sum: { liters: true, poAmount: true, actualAmount: true },
      }),
    ]);
    return {
      items: records.map(toFuelEntryView),
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / pageSize),
        totals: {
          liters: (sums._sum.liters ?? new Prisma.Decimal(0)).toFixed(3),
          poAmount: toMoney(sums._sum.poAmount),
          actualAmount: toMoney(sums._sum.actualAmount),
        },
      },
    };
  }

  async get(fuelEntryId: string): Promise<FuelEntryView> {
    return toFuelEntryView(await this.findReadable(this.prisma, fuelEntryId));
  }

  async create(
    input: CreateFuelEntryInput,
  ): Promise<AuditedResult<FuelEntryView>> {
    const tx = this.audit.getTransaction();
    assertDayAtMost(
      input.purchaseDate,
      manilaDate(this.clock()),
      'purchaseDate',
    );
    const consumer = toConsumer(input);
    await this.checkReferences(tx, input);
    const odometerWarnings = await this.checkVehicle(tx, consumer);
    assertConfirmed(
      [...odometerWarnings, ...amountWarnings(toAmounts(input))],
      input.confirmWarnings,
    );
    const { confirmWarnings: _confirm, ...fields } = input;
    const record = await tx.fuelEntry.create({
      data: {
        ...fields,
        salesInvoice: missingWhenBlank(fields.salesInvoice),
        purchaseDate: fromDay(fields.purchaseDate),
        vehicleId: consumer.vehicleId,
        containerId: consumer.containerId,
        odometer: consumer.odometer,
      },
      select: fuelEntrySelect,
    });
    return this.audited(record);
  }

  /** AC-15.1, AC-15.2: edits go through the same rules as a new entry. */
  async update(
    fuelEntryId: string,
    input: UpdateFuelEntryInput,
  ): Promise<AuditedResult<FuelEntryView>> {
    const tx = this.audit.getTransaction();
    await tx.$queryRaw`SELECT id FROM fuel_entries WHERE id = ${fuelEntryId}::uuid FOR UPDATE`;
    const before = await this.findReadable(tx, fuelEntryId);
    const current = currentConsumer(before);
    if (input.purchaseDate !== current.purchaseDate) {
      assertDayAtMost(
        input.purchaseDate,
        manilaDate(this.clock()),
        'purchaseDate',
      );
    }
    await this.checkReferences(tx, input, before);
    const consumer =
      affectsConsumer(input) || input.purchaseDate !== undefined
        ? toConsumer({ ...current, ...input })
        : undefined;
    const warnings = amountWarnings(
      toAmounts({
        liters: input.liters ?? before.liters,
        poAmount: input.poAmount ?? before.poAmount,
        actualAmount: input.actualAmount ?? before.actualAmount,
      }),
      before,
    );
    if (consumer) {
      // Fuel rows are locked first. When changing the vehicle, lock both
      // reading histories in ID order before validating the destination.
      const vehicles = [
        ...new Set([current.vehicleId, consumer.vehicleId]),
      ].sort();
      for (const id of vehicles) {
        if (id) await this.lockReadingVehicle(tx, id);
      }
      warnings.unshift(...(await this.checkVehicle(tx, consumer, before)));
    }
    assertConfirmed(warnings, input.confirmWarnings);
    const { confirmWarnings: _confirm, ...fields } = input;
    const after = await tx.fuelEntry.update({
      where: { id: fuelEntryId },
      data: {
        ...fields,
        salesInvoice: missingWhenBlank(fields.salesInvoice),
        purchaseDate:
          fields.purchaseDate === undefined
            ? undefined
            : fromDay(fields.purchaseDate),
        ...(consumer &&
          affectsConsumer(input) && {
            vehicleId: consumer.vehicleId,
            containerId: consumer.containerId,
            odometer: consumer.odometer,
          }),
      },
      select: fuelEntrySelect,
    });
    return this.audited(after, before);
  }

  private async checkReferences(
    tx: Tx,
    input: UpdateFuelEntryInput,
    before?: FuelEntryRecord,
  ): Promise<void> {
    await assertLookupReferences(tx, [
      {
        field: 'fuelStationId',
        type: 'FUEL_STATION',
        id: input.fuelStationId,
        currentId: before?.fuelStation.id,
      },
      {
        field: 'departmentId',
        type: 'DEPARTMENT',
        id: input.departmentId,
        currentId: before?.department.id,
      },
      {
        field: 'siteAreaId',
        type: 'SITE_AREA',
        id: input.siteAreaId,
        currentId: before?.siteArea.id,
      },
      // BR-17: an inactive container can't take new fuel, but an entry keeps its own.
      {
        field: 'containerId',
        type: 'CONTAINER',
        id: input.containerId,
        currentId: before?.containerId,
      },
    ]);
    // BR-17: an inactive driver can't be chosen, but an entry keeps its own.
    if (input.driverId && input.driverId !== before?.driver?.id) {
      const driver = await tx.driver.findUnique({
        where: { id: input.driverId },
        select: { isActive: true },
      });
      if (!driver) throw invalid('driverId', 'Select a driver.');
      if (!driver.isActive) {
        const message = 'Choose an active driver.';
        throw new ApiException(422, 'INACTIVE_REFERENCE', {
          message,
          details: [{ field: 'driverId', message }],
        });
      }
    }
  }

  /** BR-17 and AC-14.2 to AC-14.4 for a vehicle consumer; the vehicle row lock serializes its readings. */
  private async checkVehicle(
    tx: Tx,
    consumer: Consumer,
    before?: FuelEntryRecord,
  ): Promise<Warning[]> {
    if (consumer.consumerType !== 'VEHICLE' || !consumer.vehicleId) return [];
    if (!before) await this.lockReadingVehicle(tx, consumer.vehicleId);
    if (consumer.vehicleId !== before?.vehicleId)
      await this.vehicles.assertNotDisposed(consumer.vehicleId, tx);
    const odometer = new Prisma.Decimal(consumer.odometer ?? 0);
    const position = {
      date: fromDay(consumer.purchaseDate),
      createdAt: before?.createdAt,
      excludeId: before?.id,
    };
    const [previous, next] = await Promise.all([
      previousReading(tx, consumer.vehicleId, position),
      nextReading(tx, consumer.vehicleId, position),
    ]);
    const { error, warning } = odometerProblems(odometer, { previous, next });
    if (error) {
      throw new ApiException(422, error.code, {
        message: error.message,
        details: [{ field: 'odometer', message: error.message }],
      });
    }
    return warning ? [warning] : [];
  }

  private async lockReadingVehicle(tx: Tx, id: string): Promise<void> {
    try {
      await this.vehicles.lockReadable(tx, id);
    } catch (error) {
      if (error instanceof NotFoundException)
        throw invalid('vehicleId', 'Select a vehicle.');
      throw error;
    }
  }

  private async findReadable(
    client: Tx,
    fuelEntryId: string,
  ): Promise<FuelEntryRecord> {
    const record = await client.fuelEntry.findFirst({
      where: { AND: [this.readScope(), { id: fuelEntryId }] },
      select: fuelEntrySelect,
    });
    if (!record) throw new NotFoundException();
    return record;
  }

  private audited(
    after: FuelEntryRecord,
    before?: FuelEntryRecord,
  ): AuditedResult<FuelEntryView> {
    return {
      value: toFuelEntryView(after),
      audit: {
        entityType: 'FuelEntry',
        entityId: after.id,
        actorId: this.cls.get<AuthSession>(REQUEST_SESSION).user.id,
        before: before && toFuelSnapshot(before),
        after: toFuelSnapshot(after),
      },
    };
  }

  private readScope(): Where {
    return accessibleBy(
      this.cls.get<AppAbility>(REQUEST_ABILITY),
      'read',
    ).ofType('FuelEntry');
  }
}

function toAmounts(
  input: Record<keyof FuelAmounts, Prisma.Decimal | string>,
): FuelAmounts {
  return {
    liters: new Prisma.Decimal(input.liters),
    poAmount: new Prisma.Decimal(input.poAmount),
    actualAmount: new Prisma.Decimal(input.actualAmount),
  };
}

/** AC-15.1: a blank invoice is a missing one. */
function missingWhenBlank(
  invoice: string | null | undefined,
): string | null | undefined {
  return invoice === '' ? null : invoice;
}

/** The consumer fields an entry ends up with; the other consumer's fields are cleared. */
function toConsumer(
  input: Partial<Consumer> & Pick<Consumer, 'consumerType' | 'purchaseDate'>,
): Consumer {
  if (input.consumerType === 'VEHICLE') {
    if (!input.vehicleId) throw invalid('vehicleId', 'Select a vehicle.');
    if (!input.odometer)
      throw invalid('odometer', 'Enter the odometer reading.');
    return {
      consumerType: 'VEHICLE',
      vehicleId: input.vehicleId,
      containerId: null,
      odometer: input.odometer,
      purchaseDate: input.purchaseDate,
    };
  }
  if (!input.containerId) throw invalid('containerId', 'Select a container.');
  return {
    consumerType: 'CONTAINER',
    vehicleId: null,
    containerId: input.containerId,
    odometer: null,
    purchaseDate: input.purchaseDate,
  };
}

function currentConsumer(record: FuelEntryRecord): Consumer {
  return {
    consumerType: record.consumerType,
    vehicleId: record.vehicleId,
    containerId: record.containerId,
    odometer: record.odometer?.toFixed(1) ?? null,
    purchaseDate: toDay(record.purchaseDate),
  };
}

function affectsConsumer(input: UpdateFuelEntryInput): boolean {
  return (
    input.consumerType !== undefined ||
    input.vehicleId !== undefined ||
    input.containerId !== undefined ||
    input.odometer !== undefined
  );
}

/** Where an entry sits; a new one (no `createdAt`) comes after every same-day entry. */
interface Position {
  date: Date;
  createdAt?: Date;
  excludeId?: string;
}

const readingSelect = { odometer: true, purchaseDate: true } as const;

function toReading(
  row: { odometer: Prisma.Decimal | null; purchaseDate: Date } | null,
): Reading | null {
  if (!row?.odometer) return null;
  return { odometer: row.odometer, purchaseDate: toDay(row.purchaseDate) };
}

/** Entries are ordered by purchase date, then by when they were entered (PRD F5 edge cases). */
async function previousReading(
  client: Tx,
  vehicleId: string,
  position: Position,
): Promise<Reading | null> {
  const row = await client.fuelEntry.findFirst({
    where: {
      vehicleId,
      id: position.excludeId ? { not: position.excludeId } : undefined,
      OR: [
        { purchaseDate: { lt: position.date } },
        {
          purchaseDate: position.date,
          ...(position.createdAt && { createdAt: { lt: position.createdAt } }),
        },
      ],
    },
    orderBy: [{ purchaseDate: 'desc' }, { createdAt: 'desc' }],
    select: readingSelect,
  });
  return toReading(row);
}

async function nextReading(
  client: Tx,
  vehicleId: string,
  position: Position,
): Promise<Reading | null> {
  const row = await client.fuelEntry.findFirst({
    where: {
      vehicleId,
      id: position.excludeId ? { not: position.excludeId } : undefined,
      OR: [
        { purchaseDate: { gt: position.date } },
        ...(position.createdAt
          ? [
              {
                purchaseDate: position.date,
                createdAt: { gt: position.createdAt },
              },
            ]
          : []),
      ],
    },
    orderBy: [{ purchaseDate: 'asc' }, { createdAt: 'asc' }],
    select: readingSelect,
  });
  return toReading(row);
}

function listWhere(query: ListFuelEntriesQuery, today: string): Where {
  // AC-16.1: the current Manila month when no range is given.
  const { from, to } = rangeOrMonth(query, today);
  const q = query.q?.replace(/[\\%_]/g, '\\$&');
  return {
    consumerType: query.consumerType,
    vehicleId: query.vehicleId,
    containerId: query.containerId,
    departmentId: query.departmentId,
    siteAreaId: query.siteAreaId,
    fuelStationId: query.fuelStationId,
    driverId: query.driverId,
    ...(query.missingInvoice !== undefined && {
      salesInvoice: query.missingInvoice ? null : { not: null },
    }),
    purchaseDate: {
      gte: from ? fromDay(from) : undefined,
      lte: to ? fromDay(to) : undefined,
    },
    ...(q && {
      OR: [
        { poNumber: { contains: q, mode: 'insensitive' } },
        { salesInvoice: { contains: q, mode: 'insensitive' } },
      ],
    }),
  };
}

function listOrder(
  sort: ListFuelEntriesQuery['sort'],
): Prisma.FuelEntryOrderByWithRelationInput[] {
  const [field, direction] = sort.split(':') as [
    'purchaseDate' | 'actualAmount' | 'liters',
    'asc' | 'desc',
  ];
  return [{ [field]: direction }, { createdAt: 'desc' }, { id: 'asc' }];
}
