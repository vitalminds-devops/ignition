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
import { CLOCK } from '#src/common/clock.js';
import type { Clock } from '#src/common/clock.js';
import { ApiException } from '#src/common/api-error.js';
import type { Paginated } from '#src/common/schemas.js';
import { FilesService } from '#src/files/files.service.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import type { Prisma } from '#src/generated/prisma/client.js';
import { ComplianceType } from '#src/generated/prisma/enums.js';
import { SettingsService } from '#src/settings/settings.service.js';
import type {
  InitialPeriod,
  VehicleCompliance,
  VehicleComplianceProvider,
} from '#src/vehicles/vehicle-compliance.registry.js';
import { searchWhere } from '#src/vehicles/vehicle-list.js';
import { VehiclesService } from '#src/vehicles/vehicles.service.js';
import type { ReminderItem } from '#src/reminders/reminder-digest.js';
import { manilaDate } from './compliance-status.js';
import type { Day } from './compliance-status.js';
import {
  fromDay,
  periodSelect,
  toDay,
  toPeriodSnapshot,
  toPeriodView,
  typeState,
  vehicleCompliance,
} from './compliance-view.js';
import type { PeriodRecord, PeriodView } from './compliance-view.js';
import { compareUrgency, matchesFilters } from './compliance-list.js';
import { periodDocumentsIssue } from './compliance.schemas.js';
import type {
  CreatePeriodInput,
  ListComplianceQuery,
  ListPeriodsQuery,
  UpdatePeriodInput,
  VoidPeriodInput,
} from './compliance.schemas.js';

type Tx = Prisma.TransactionClient;

function invalidField(field: string, message: string): ApiException {
  return new ApiException(400, 'VALIDATION_FAILED', {
    message: 'Some fields are invalid.',
    details: [{ field, message }],
  });
}

export interface ComplianceRow extends VehicleCompliance {
  vehicle: { id: string; plateNumber: string; brand: string; model: string };
}

@Injectable()
export class ComplianceService implements VehicleComplianceProvider {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly cls: ClsService,
    private readonly audit: AuditService,
    private readonly files: FilesService,
    private readonly settings: SettingsService,
    private readonly vehicles: VehiclesService,
  ) {}

  async getCompliance(
    vehicleIds: string[],
    client: Tx,
  ): Promise<Map<string, VehicleCompliance>> {
    // Sequential: `client` may be an interactive transaction.
    const { today, windowDays } = await this.context(client);
    const states = new Map<string, VehicleCompliance>();
    const batchSize = 2500;
    for (let offset = 0; offset < vehicleIds.length; offset += batchSize) {
      const ids = vehicleIds.slice(offset, offset + batchSize);
      const periods = await client.compliancePeriod.findMany({
        where: { vehicleId: { in: ids }, status: 'ACTIVE' },
        select: { vehicleId: true, type: true, startDate: true, endDate: true },
      });
      const withTopLoad = await client.vehicle.findMany({
        where: { id: { in: ids }, ownership: 'COMPANY', hasTopLoad: true },
        select: { id: true },
      });
      const topLoadIds = new Set(withTopLoad.map(({ id }) => id));
      const byVehicle = new Map<string, typeof periods>();
      for (const period of periods) {
        const matching = byVehicle.get(period.vehicleId);
        if (matching) matching.push(period);
        else byVehicle.set(period.vehicleId, [period]);
      }
      for (const id of ids)
        states.set(
          id,
          vehicleCompliance(byVehicle.get(id) ?? [], {
            today,
            windowDays,
            hasTopLoad: topLoadIds.has(id),
          }),
        );
    }
    return states;
  }

  /**
   * Registration, insurance, and applicable top load that are Expiring soon or
   * Expired on active, non-Disposed Company vehicles (BR-12, BR-40). Runs
   * without a user, for the digest too.
   */
  async dueItems(): Promise<ReminderItem[]> {
    const vehicles = await this.prisma.vehicle.findMany({
      where: {
        ownership: 'COMPANY',
        OR: [{ manualStatus: null }, { manualStatus: { not: 'DISPOSED' } }],
      },
      select: { id: true, plateNumber: true, brand: true, model: true },
    });
    const compliance = await this.getCompliance(
      vehicles.map(({ id }) => id),
      this.prisma,
    );
    return vehicles.flatMap((vehicle) => {
      const state = compliance.get(vehicle.id) as VehicleCompliance;
      return Object.values(ComplianceType).flatMap((kind) => {
        const { status, endDate, daysLeft } = typeState(state, kind);
        if (status !== 'EXPIRING_SOON' && status !== 'EXPIRED') return [];
        if (endDate === null || daysLeft === null) return [];
        return [
          {
            kind,
            status,
            dueDate: endDate,
            daysLeft,
            vehicle,
            driver: null,
            recordId: vehicle.id,
          },
        ];
      });
    });
  }

  // shortcut: computed in memory for every active Company vehicle; fine for a fleet of hundreds, move to SQL if it grows to thousands.
  async list(query: ListComplianceQuery): Promise<Paginated<ComplianceRow>> {
    const vehicles = await this.prisma.vehicle.findMany({
      where: {
        AND: [
          accessibleBy(this.ability(), 'read').ofType('Vehicle'),
          { ownership: 'COMPANY' },
          {
            OR: [{ manualStatus: null }, { manualStatus: { not: 'DISPOSED' } }],
          },
          searchWhere(query.q),
        ],
      },
      select: {
        id: true,
        plateNumber: true,
        plateKey: true,
        brand: true,
        model: true,
      },
    });
    const compliance = await this.getCompliance(
      vehicles.map(({ id }) => id),
      this.prisma,
    );
    const rows = vehicles
      .map(({ plateKey: _plateKey, ...vehicle }) => ({
        vehicle,
        ...(compliance.get(vehicle.id) as VehicleCompliance),
      }))
      .filter((row) => matchesFilters(row, query))
      .sort((a, b) => compareUrgency(a, b, query.sort));
    const { page, pageSize } = query;
    return {
      items: rows.slice((page - 1) * pageSize, page * pageSize),
      meta: {
        page,
        pageSize,
        totalItems: rows.length,
        totalPages: Math.ceil(rows.length / pageSize),
      },
    };
  }

  async listPeriods(
    vehicleId: string,
    query: ListPeriodsQuery,
  ): Promise<Paginated<PeriodView>> {
    const vehicle = await this.vehicles.get(vehicleId);
    const { page, pageSize, type, status, sort } = query;
    const where = { vehicleId, type, status };
    const [records, totalItems, compliance, { today }] = await Promise.all([
      findPage(page, pageSize, (offset) =>
        this.prisma.compliancePeriod.findMany({
          where,
          orderBy: [
            { startDate: sort === 'startDate:asc' ? 'asc' : 'desc' },
            { id: 'asc' },
          ],
          skip: offset,
          take: pageSize,
          select: periodSelect,
        }),
      ),
      this.prisma.compliancePeriod.count({ where }),
      this.getCompliance([vehicle.id], this.prisma),
      this.context(),
    ]);
    const state = compliance.get(vehicle.id) as VehicleCompliance;
    return {
      items: records.map((record) => toPeriodView(record, state, today)),
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / pageSize),
      },
    };
  }

  async create(
    vehicleId: string,
    input: CreatePeriodInput,
  ): Promise<AuditedResult<PeriodView>> {
    const tx = this.audit.getTransaction();
    const record = await this.createPeriod(tx, vehicleId, input);
    return this.audited(tx, record);
  }

  async createInitialPeriods(
    vehicleId: string,
    periods: InitialPeriod[],
    tx: Tx,
  ): Promise<void> {
    for (const period of periods) {
      const record = await this.createPeriod(tx, vehicleId, period);
      await this.audit.record(tx, {
        action: 'compliance_period.created',
        entityType: 'CompliancePeriod',
        entityId: record.id,
        actorId: this.userId(),
        after: toPeriodSnapshot(record),
      });
    }
  }

  async update(
    periodId: string,
    input: UpdatePeriodInput,
  ): Promise<AuditedResult<PeriodView>> {
    const tx = this.audit.getTransaction();
    const before = await this.loadActive(tx, periodId);
    const startDate = input.startDate ?? toDay(before.startDate);
    const endDate = input.endDate ?? toDay(before.endDate);
    if (endDate <= startDate)
      throw invalidField('endDate', 'End date must be after the start date');
    // Older registration periods have no CR, so any edit asks for one (AC-09.5).
    const documentsIssue = periodDocumentsIssue({
      type: before.type,
      documentFileId: input.documentFileId ?? before.documentFileId,
      crDocumentFileId: input.crDocumentFileId ?? before.crDocumentFileId,
    });
    if (documentsIssue) throw invalidField('crDocumentFileId', documentsIssue);
    await this.assertNoOverlap(tx, {
      vehicleId: before.vehicleId,
      type: before.type,
      startDate,
      endDate,
      exceptId: periodId,
    });
    if (input.documentFileId && input.documentFileId !== before.documentFileId)
      await this.attach(tx, input.documentFileId, before.type);
    if (
      input.crDocumentFileId &&
      input.crDocumentFileId !== before.crDocumentFileId
    )
      await this.attach(tx, input.crDocumentFileId, before.type);
    const after = await saveDates(() =>
      tx.compliancePeriod.update({
        where: { id: periodId },
        data: {
          referenceNumber: input.referenceNumber,
          documentFileId: input.documentFileId,
          crDocumentFileId: input.crDocumentFileId,
          startDate: input.startDate && fromDay(input.startDate),
          endDate: input.endDate && fromDay(input.endDate),
        },
        select: periodSelect,
      }),
    );
    return this.audited(tx, after, before);
  }

  async void(
    periodId: string,
    { reason }: VoidPeriodInput,
  ): Promise<AuditedResult<PeriodView>> {
    const tx = this.audit.getTransaction();
    const before = await this.loadActive(tx, periodId);
    const after = await tx.compliancePeriod.update({
      where: { id: periodId },
      data: {
        status: 'VOIDED',
        voidReason: reason,
        voidedAt: this.clock(),
        voidedById: this.userId(),
      },
      select: periodSelect,
    });
    return this.audited(tx, after, before);
  }

  private async createPeriod(
    tx: Tx,
    vehicleId: string,
    input: CreatePeriodInput,
  ): Promise<PeriodRecord> {
    const vehicle = await this.vehicles.lockReadable(tx, vehicleId);
    if (vehicle.ownership !== 'COMPANY') {
      throw new ApiException(422, 'VEHICLE_NOT_COMPANY', {
        message: 'Registration and insurance apply to Company vehicles only.',
      });
    }
    if (input.type === 'TOP_LOAD' && !vehicle.hasTopLoad) {
      throw new ApiException(422, 'TOP_LOAD_NOT_APPLICABLE', {
        message: 'Turn on Has top load before adding a top load period.',
      });
    }
    await this.vehicles.assertNotDisposed(vehicleId, tx);
    await this.assertNoOverlap(tx, { ...input, vehicleId });
    await this.attach(tx, input.documentFileId, input.type);
    if (input.crDocumentFileId)
      await this.attach(tx, input.crDocumentFileId, input.type);
    return saveDates(() =>
      tx.compliancePeriod.create({
        data: {
          vehicleId,
          type: input.type,
          referenceNumber: input.referenceNumber,
          startDate: fromDay(input.startDate),
          endDate: fromDay(input.endDate),
          documentFileId: input.documentFileId,
          crDocumentFileId: input.crDocumentFileId,
        },
        select: periodSelect,
      }),
    );
  }

  /** Locks the period's vehicle, then refuses voided periods (BR-10). */
  private async loadActive(tx: Tx, periodId: string): Promise<PeriodRecord> {
    const found = await tx.compliancePeriod.findUnique({
      where: { id: periodId },
      select: { vehicleId: true },
    });
    if (!found) throw new NotFoundException();
    await this.vehicles.lockReadable(tx, found.vehicleId);
    const record = await tx.compliancePeriod.findUniqueOrThrow({
      where: { id: periodId },
      select: periodSelect,
    });
    if (record.status === 'VOIDED') {
      throw new ApiException(422, 'PERIOD_VOIDED', {
        message: "A voided period can't be changed.",
      });
    }
    return record;
  }

  /** The friendly half of AC-09.3; the exclusion constraint is the backstop. */
  private async assertNoOverlap(
    tx: Tx,
    period: {
      vehicleId: string;
      type: ComplianceType;
      startDate: Day;
      endDate: Day;
      exceptId?: string;
    },
  ): Promise<void> {
    const conflict = await tx.compliancePeriod.findFirst({
      where: {
        vehicleId: period.vehicleId,
        type: period.type,
        status: 'ACTIVE',
        id: period.exceptId ? { not: period.exceptId } : undefined,
        // '[)' ranges: a renewal may start on the previous end date (AC-10.1).
        startDate: { lt: fromDay(period.endDate) },
        endDate: { gt: fromDay(period.startDate) },
      },
      select: { startDate: true, endDate: true },
    });
    if (conflict)
      throw overlap(toDay(conflict.startDate), toDay(conflict.endDate));
  }

  private attach(tx: Tx, fileId: string, type: ComplianceType): Promise<void> {
    return this.files.lockForAttachment(
      tx,
      fileId,
      'COMPLIANCE_DOCUMENT',
      this.userId(),
      type,
    );
  }

  private async audited(
    tx: Tx,
    after: PeriodRecord,
    before?: PeriodRecord,
  ): Promise<AuditedResult<PeriodView>> {
    const compliance = await this.getCompliance([after.vehicleId], tx);
    const { today } = await this.context(tx);
    return {
      value: toPeriodView(
        after,
        compliance.get(after.vehicleId) as VehicleCompliance,
        today,
      ),
      audit: {
        entityType: 'CompliancePeriod',
        entityId: after.id,
        actorId: this.userId(),
        before: before && toPeriodSnapshot(before),
        after: toPeriodSnapshot(after),
      },
    };
  }

  private async context(
    client: Tx = this.prisma,
  ): Promise<{ today: Day; windowDays: number }> {
    const { reminderWindowDays } = await this.settings.values(client);
    return { today: manilaDate(this.clock()), windowDays: reminderWindowDays };
  }

  private userId(): string {
    return this.cls.get<AuthSession>(REQUEST_SESSION).user.id;
  }

  private ability(): AppAbility {
    return this.cls.get<AppAbility>(REQUEST_ABILITY);
  }
}

function overlap(startDate: Day, endDate: Day): ApiException {
  const message = `Overlaps the period from ${startDate} to ${endDate}.`;
  return new ApiException(422, 'PERIOD_OVERLAP', {
    message,
    details: [{ field: 'startDate', message }],
  });
}

/** Maps the exclusion constraint (SQLSTATE 23P01) to the same 422 when two saves race. */
async function saveDates(
  write: () => Promise<PeriodRecord>,
): Promise<PeriodRecord> {
  try {
    return await write();
  } catch (error) {
    if (String(error).includes('compliance_periods_no_overlap'))
      throw new ApiException(422, 'PERIOD_OVERLAP', {
        message: 'Overlaps another period of this type.',
      });
    throw error;
  }
}
