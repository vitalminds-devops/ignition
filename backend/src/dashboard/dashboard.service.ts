import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { AuditService, formatPersonName } from '#src/audit/audit.service.js';
import type { AuthAccount } from '#src/auth/auth-account.js';
import type { AppAbility } from '#src/authz/casl-prisma.js';
import type { SubjectName } from '#src/authz/subjects.js';
import { OVERDUE_AFTER_MS } from '#src/checklists/checklist-view.js';
import { manilaMonthRange } from '#src/common/date-range.js';
import { manilaDate } from '#src/compliance/compliance-status.js';
import { fromDay, toDay } from '#src/compliance/compliance-view.js';
import { daysUntil, licenseStatus } from '#src/drivers/driver-rules.js';
import { fuelEfficiency } from '#src/fuel/fuel-efficiency.js';
import { Prisma, PrismaClient } from '#src/generated/prisma/client.js';
import { approvalQueueWhere } from '#src/job-orders/approval-queue.js';
import type { ReminderItem } from '#src/reminders/reminder-digest.js';
import { SettingsService } from '#src/settings/settings.service.js';
import {
  NO_COMPLIANCE,
  VehicleComplianceRegistry,
} from '#src/vehicles/vehicle-compliance.registry.js';
import type { SummaryQuery } from '#src/vehicles/vehicles.schemas.js';

const COMPANY = { ownership: 'COMPANY' } as const;
type UpcomingExpiry = Omit<ReminderItem, 'status'> & {
  status: 'EXPIRING_SOON' | 'UPCOMING';
};
const readableActivityEntities = {
  Assignment: 'Assignment',
  CarWash: 'CarWash',
  Checklist: 'Checklist',
  CompliancePeriod: 'CompliancePeriod',
  Driver: 'Driver',
  FuelEntry: 'FuelEntry',
  JobOrder: 'JobOrder',
  LookupValue: 'Lookup',
  Mechanic: 'Mechanic',
  SparePart: 'SparePart',
  StockMovement: 'StockMovement',
  Vehicle: 'Vehicle',
  Vendor: 'Vendor',
} satisfies Record<string, SubjectName>;

const zero = new Prisma.Decimal(0);
const money = (amount: Prisma.Decimal) => ({
  amount: amount.toFixed(2),
  currency: 'PHP' as const,
});
const fuelTotals = (liters: Prisma.Decimal, spend: Prisma.Decimal) => ({
  liters: liters.toFixed(3),
  spend: money(spend),
});

@Injectable()
export class DashboardService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly complianceRegistry: VehicleComplianceRegistry,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly logger: PinoLogger,
  ) {}

  async get(query: SummaryQuery, ability: AppAbility, user: AuthAccount) {
    const now = new Date();
    const today = manilaDate(now);
    const fallback = manilaMonthRange(query.from ?? query.to ?? today);
    const from = query.from ?? fallback.from;
    const to = query.to ?? fallback.to;
    const sectionErrors: string[] = [];
    const load = async <T>(key: string, section: Promise<T> | null) => {
      try {
        return await section;
      } catch (error) {
        sectionErrors.push(key);
        this.logger.error({
          event: 'dashboard.section_failed',
          section: key,
          error: error instanceof Error ? error.name : 'Error',
        });
        return null;
      }
    };
    const [
      fleet,
      compliance,
      jobOrders,
      checklists,
      fuel,
      lowStockParts,
      recentActivity,
    ] = await Promise.all([
      load('fleet', ability.can('read', 'Vehicle') ? this.fleet() : null),
      load(
        'compliance',
        ability.can('read', 'CompliancePeriod')
          ? this.compliance(today, ability.can('read', 'Driver'))
          : null,
      ),
      load(
        'jobOrders',
        ability.can('read', 'JobOrder') ? this.jobOrders(user) : null,
      ),
      load(
        'checklists',
        ability.can('read', 'Checklist') ? this.checklists(now) : null,
      ),
      load(
        'fuel',
        ability.can('read', 'FuelEntry') ? this.fuel(from, to) : null,
      ),
      load(
        'lowStockParts',
        ability.can('read', 'SparePart') ? this.lowStockParts() : null,
      ),
      load(
        'recentActivity',
        ability.can('read', 'History')
          ? this.audit.recentActivity(
              ability.can('read', 'AuditLog')
                ? undefined
                : Object.entries(readableActivityEntities)
                    .filter(([, subject]) => ability.can('read', subject))
                    .map(([type]) => type),
            )
          : null,
      ),
    ]);
    return {
      from,
      to,
      fleet,
      compliance,
      jobOrders,
      checklists,
      fuel,
      lowStockParts,
      recentActivity,
      ...(sectionErrors.length && { sectionErrors }),
    };
  }

  private async fleet() {
    const groups = await this.prisma.vehicle.groupBy({
      where: COMPANY,
      by: ['manualStatus', 'derivedStatus'],
      _count: { _all: true },
    });
    const byStatus = {
      AVAILABLE: 0,
      ASSIGNED: 0,
      UNDER_REPAIR: 0,
      UNDER_MAINTENANCE: 0,
      OUT_OF_SERVICE: 0,
      FOR_DISPOSAL: 0,
      DISPOSED: 0,
    };
    for (const group of groups)
      byStatus[group.manualStatus ?? group.derivedStatus] += group._count._all;
    return {
      byStatus,
      total: Object.values(byStatus).reduce((a, b) => a + b, 0),
    };
  }

  private async compliance(today: string, canReadDrivers: boolean) {
    const [vehicles, licenses] = await Promise.all([
      this.prisma.vehicle.findMany({
        where: COMPANY,
        select: {
          id: true,
          plateNumber: true,
          brand: true,
          model: true,
          manualStatus: true,
        },
      }),
      canReadDrivers ? this.upcomingLicenses(today) : [],
    ]);
    const states = await this.complianceRegistry.getCompliance(
      vehicles.map(({ id }) => id),
      this.prisma,
    );
    const counts = { COMPLIANT: 0, EXPIRING_SOON: 0, EXPIRED: 0, MISSING: 0 };
    const upcoming: UpcomingExpiry[] = [...licenses];
    for (const { manualStatus, ...vehicle } of vehicles) {
      const state = states.get(vehicle.id) ?? NO_COMPLIANCE;
      counts[state.overall]++;
      if (manualStatus === 'DISPOSED') continue;
      for (const [kind, coverage] of [
        ['REGISTRATION', state.registration],
        ['INSURANCE', state.insurance],
        ['TOP_LOAD', state.topLoad],
      ] as const) {
        if (!coverage.endDate || coverage.endDate < today) continue;
        upcoming.push({
          kind,
          status:
            coverage.status === 'EXPIRING_SOON' ? 'EXPIRING_SOON' : 'UPCOMING',
          dueDate: coverage.endDate,
          daysLeft: daysUntil(today, coverage.endDate),
          vehicle,
          driver: null,
          recordId: vehicle.id,
        });
      }
    }
    const nextTen = upcoming
      .sort(
        (a, b) =>
          a.dueDate.localeCompare(b.dueDate) ||
          a.recordId.localeCompare(b.recordId) ||
          a.kind.localeCompare(b.kind),
      )
      .slice(0, 10);
    return { counts, upcoming: nextTen };
  }

  private async upcomingLicenses(today: string): Promise<UpcomingExpiry[]> {
    const [drivers, settings] = await Promise.all([
      this.prisma.driver.findMany({
        where: {
          isActive: true,
          anonymizedAt: null,
          licenseExpiresOn: { gte: fromDay(today) },
        },
        select: {
          id: true,
          firstName: true,
          middleName: true,
          lastName: true,
          licenseExpiresOn: true,
        },
        orderBy: [{ licenseExpiresOn: 'asc' }, { id: 'asc' }],
        take: 10,
      }),
      this.settings.values(),
    ]);
    return drivers.map((driver) => {
      const dueDate = toDay(driver.licenseExpiresOn);
      return {
        kind: 'DRIVER_LICENSE',
        status:
          licenseStatus(dueDate, today, settings.reminderWindowDays) ===
          'EXPIRING_SOON'
            ? 'EXPIRING_SOON'
            : 'UPCOMING',
        dueDate,
        daysLeft: daysUntil(today, dueDate),
        vehicle: null,
        driver: { id: driver.id, name: formatPersonName(driver) },
        recordId: driver.id,
      };
    });
  }

  private async jobOrders(user: AuthAccount) {
    const [groups, awaitingMyApproval] = await Promise.all([
      this.prisma.jobOrder.groupBy({
        where: { status: { in: ['FOR_APPROVAL', 'IN_PROGRESS', 'ON_HOLD'] } },
        by: ['status'],
        _count: { _all: true },
      }),
      user.canApproveJobOrders
        ? this.prisma.jobOrder.count({ where: approvalQueueWhere(user) })
        : 0,
    ]);
    const counts = new Map(
      groups.map((group) => [group.status, group._count._all]),
    );
    return {
      awaitingApproval: counts.get('FOR_APPROVAL') ?? 0,
      awaitingMyApproval,
      inProgress: counts.get('IN_PROGRESS') ?? 0,
      onHold: counts.get('ON_HOLD') ?? 0,
    };
  }

  private async checklists(now: Date) {
    const [flagged, overdue] = await Promise.all([
      this.prisma.checklist.count({ where: { hasIssues: true } }),
      this.prisma.checklist.count({
        where: {
          status: 'OPEN',
          startedAt: { lt: new Date(now.getTime() - OVERDUE_AFTER_MS) },
        },
      }),
    ]);
    return { flagged, overdue };
  }

  private async fuel(from: string, to: string) {
    const purchaseDate = { gte: fromDay(from), lte: fromDay(to) };
    const [groups, top, efficiency] = await Promise.all([
      this.prisma.fuelEntry.groupBy({
        by: ['consumerType'],
        where: { purchaseDate },
        _sum: { liters: true, actualAmount: true },
      }),
      this.prisma.fuelEntry.groupBy({
        by: ['vehicleId'],
        where: { purchaseDate, vehicleId: { not: null } },
        _sum: { liters: true, actualAmount: true },
        orderBy: [{ _sum: { actualAmount: 'desc' } }, { vehicleId: 'asc' }],
        take: 10,
      }),
      fuelEfficiency(this.prisma, { from, to }),
    ]);
    const refs = await this.prisma.vehicle.findMany({
      where: {
        id: {
          in: top.flatMap(({ vehicleId }) => (vehicleId ? [vehicleId] : [])),
        },
      },
      select: { id: true, plateNumber: true, brand: true, model: true },
    });
    const byId = new Map(refs.map((vehicle) => [vehicle.id, vehicle]));
    const vehicle = groups.find(
      ({ consumerType }) => consumerType === 'VEHICLE',
    )?._sum;
    const container = groups.find(
      ({ consumerType }) => consumerType === 'CONTAINER',
    )?._sum;
    const liters = (vehicle?.liters ?? zero).plus(container?.liters ?? zero);
    const spend = (vehicle?.actualAmount ?? zero).plus(
      container?.actualAmount ?? zero,
    );
    const distance = efficiency.reduce(
      (sum, row) => sum.plus(row.distance),
      zero,
    );
    const measuredLiters = efficiency.reduce(
      (sum, row) => sum.plus(row.liters),
      zero,
    );
    return {
      vehicles: fuelTotals(
        vehicle?.liters ?? zero,
        vehicle?.actualAmount ?? zero,
      ),
      containers: fuelTotals(
        container?.liters ?? zero,
        container?.actualAmount ?? zero,
      ),
      averagePricePerLiter: liters.isZero() ? null : money(spend.div(liters)),
      fleetKmPerLiter: measuredLiters.isZero()
        ? null
        : distance.div(measuredLiters).toFixed(2),
      topVehicles: top.flatMap(({ vehicleId, _sum }) => {
        const ref = vehicleId && byId.get(vehicleId);
        return ref
          ? [
              {
                vehicle: ref,
                ...fuelTotals(_sum.liters ?? zero, _sum.actualAmount ?? zero),
              },
            ]
          : [];
      }),
    };
  }

  private async lowStockParts() {
    const parts = await this.prisma.sparePart.findMany({
      where: {
        isActive: true,
        currentStock: { lte: this.prisma.sparePart.fields.minimumStock },
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        code: true,
        name: true,
        currentStock: true,
        minimumStock: true,
      },
    });
    return parts.map(({ currentStock, minimumStock, ...part }) => ({
      ...part,
      currentStock: currentStock.toFixed(2),
      minimumStock: minimumStock.toFixed(2),
    }));
  }
}
