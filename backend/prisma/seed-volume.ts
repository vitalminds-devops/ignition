/**
 * Load-test volume dataset (T-6.2, NFR-01, NFR-13): 300 vehicles, 100 users, and
 * 5 years of checklists, fuel, job orders, car washes, and stock. Every row is tagged
 * (volume/volume-tags.ts), so `--wipe` removes only this data and leaves the UAT seed.
 *
 *   LOAD_DATABASE_URL=postgresql://owner@host/db LOAD_SEED_PASSWORD=… \
 *     pnpm run db:seed:volume -- --database db
 *   LOAD_DATABASE_URL=… pnpm run db:wipe:volume -- --database db
 *
 * LOAD_DATABASE_URL is read only from the environment, never from the root .env,
 * and must use the owner role (the wipe deletes rows the app role cannot).
 */
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { argon2id, hash } from 'argon2';
import { Client } from 'pg';
import { z } from 'zod';
import { manilaDate } from '../src/compliance/compliance-status.js';
import { postgresUrlSchema } from '../src/config/postgres-url.js';
import type { Prisma, PrismaClient } from '../src/generated/prisma/client.js';
import type {
  DerivedVehicleStatus,
  FileCategory,
  InspectionResult,
  JobOrderAction,
  JobOrderStatus,
  LookupType,
  ServiceType,
  UserRole,
} from '../src/generated/prisma/enums.js';
import { workStatuses } from '../src/job-orders/job-order-transitions.js';
import { createPrismaClient } from '../src/prisma/prisma-client.js';
import { deriveStatus, toPlateKey } from '../src/vehicles/vehicle-status.js';
import {
  assignJobOrderNumbers,
  createRandom,
  formatCents,
  formatMilliliters,
  formatTenths,
  fuelCents,
  planStockLedger,
  planVehicleTimeline,
  purchaseOrderCents,
  randomInt,
  type VehicleTimeline,
} from './volume/volume-plan.js';
import { assertTargetDatabase, LOAD_TAGS } from './volume/volume-tags.js';
import { wipeVolumeData } from './volume/wipe-volume.js';

// ---------- settings ----------
const { values: args } = parseArgs({
  // pnpm forwards a literal "--" separator.
  args: process.argv.slice(2).filter((arg) => arg !== '--'),
  options: {
    database: { type: 'string' },
    wipe: { type: 'boolean', default: false },
  },
});
const env = z
  .object({
    NODE_ENV: z.string().optional(),
    LOAD_DATABASE_URL: postgresUrlSchema,
    LOAD_SEED_PASSWORD: args.wipe ? z.string().optional() : z.string().min(12),
  })
  .parse(process.env);
if (env.NODE_ENV === 'production')
  throw new Error('The volume seed never runs in production.');
assertTargetDatabase(env.LOAD_DATABASE_URL, args.database);

// ---------- sizes ----------
const DAYS = 5 * 365;
const COMPANY_VEHICLES = 270;
const PERSONAL_VEHICLES = 30;
const ASSIGNED_VEHICLES = 90;
const DRIVERS = 90;
const DRIVER_USERS = 70;
const PARTS = 150;
const VENDORS = 20;
const MECHANICS = 15;
const CONTAINERS = 4;
const OFFICE_USERS: ReadonlyArray<[UserRole, string, number, number]> = [
  // role, username part, count, approvers among them
  ['ADMIN', 'admin', 4, 0],
  ['FLEET_OFFICER', 'fleet', 10, 2],
  ['MAINTENANCE_OFFICER', 'maint', 10, 2],
  ['VIEWER', 'viewer', 6, 2],
];
const LOOKUP_COUNTS: ReadonlyArray<[LookupType, number]> = [
  ['DEPARTMENT', 8],
  ['SITE_AREA', 12],
  ['CONTAINER', CONTAINERS],
  ['VEHICLE_COMPANY', 3],
  ['PARTNER', 4],
  ['VEHICLE_CATEGORY', 5],
  ['FUEL_STATION', 6],
];
const MODELS = [
  ['Toyota', 'Hilux'],
  ['Mitsubishi', 'L300'],
  ['Isuzu', 'D-Max'],
  ['Nissan', 'Navara'],
  ['Toyota', 'Hiace'],
] as const;
const CHUNK = 1_000;
const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const MANILA_OFFSET_MINUTES = 8 * 60;

// ---------- dates ----------
const TODAY_MS = Date.parse(manilaDate(new Date()));
/** The calendar day for a day index (0 = five years ago, DAYS - 1 = today), for @db.Date. */
const dayOf = (dayIndex: number): Date =>
  new Date(TODAY_MS + (dayIndex - (DAYS - 1)) * DAY_MS);
/** A Manila wall-clock minute on that day, as a UTC instant. */
const at = (dayIndex: number, manilaMinute: number): Date =>
  new Date(
    dayOf(dayIndex).getTime() +
      (manilaMinute - MANILA_OFFSET_MINUTES) * MINUTE_MS,
  );
const lastDay = (dayIndex: number): number => Math.min(dayIndex, DAYS - 1);
const pad = (value: number, width: number): string =>
  String(value).padStart(width, '0');
const pick = <T>(items: readonly T[], index: number): T =>
  items[index % items.length];

const random = createRandom(57);

// ---------- batched inserts ----------
type Rows = {
  files: Prisma.FileCreateManyInput[];
  checklists: Prisma.ChecklistCreateManyInput[];
  fuel: Prisma.FuelEntryCreateManyInput[];
  washes: Prisma.CarWashCreateManyInput[];
};

/** Inserts in chunks that stay under PostgreSQL's 65,535 bind-parameter limit. */
async function insertChunks<T>(
  rows: T[],
  insert: (data: T[]) => Promise<unknown>,
): Promise<void> {
  for (let start = 0; start < rows.length; start += CHUNK) {
    await insert(rows.slice(start, start + CHUNK));
  }
}

async function flush(prisma: PrismaClient, rows: Rows): Promise<void> {
  // Files first: checklists and car washes reference them.
  await insertChunks(rows.files, (data) => prisma.file.createMany({ data }));
  await insertChunks(rows.checklists, (data) =>
    prisma.checklist.createMany({ data }),
  );
  await insertChunks(rows.fuel, (data) =>
    prisma.fuelEntry.createMany({ data }),
  );
  await insertChunks(rows.washes, (data) =>
    prisma.carWash.createMany({ data }),
  );
  for (const list of Object.values(rows)) list.length = 0;
}

function fileRow(
  rows: Rows,
  input: { category: FileCategory; uploadedById: string; createdAt: Date },
): string {
  const id = randomUUID();
  const isPhoto =
    input.category === 'ODOMETER_PHOTO' || input.category === 'CAR_WASH_PHOTO';
  rows.files.push({
    id,
    ...input,
    storageKey: `${LOAD_TAGS.storageKey}${id}`,
    originalName: isPhoto ? 'photo.jpg' : 'document.pdf',
    mimeType: isPhoto ? 'image/jpeg' : 'application/pdf',
    sizeBytes: 1,
  });
  return id;
}

// ---------- reference data ----------
interface Reference {
  lookups: Record<LookupType, string[]>;
  officeUsers: Record<string, string[]>;
  approverIds: Record<string, string[]>;
  driverIds: string[];
  driverUserIds: Array<string | undefined>;
  vendorIds: string[];
  mechanicIds: string[];
  parts: Array<{ id: string; priceCents: number; vendorId: string }>;
}

async function createLookups(
  prisma: PrismaClient,
): Promise<Record<LookupType, string[]>> {
  const lookups = {} as Record<LookupType, string[]>;
  const data = LOOKUP_COUNTS.flatMap(([type, count]) => {
    lookups[type] = [];
    return Array.from({ length: count }, (_, i) => {
      const id = randomUUID();
      lookups[type].push(id);
      const name = `${LOAD_TAGS.name}${type.toLowerCase().replace('_', ' ')} ${pad(i + 1, 2)}`;
      return {
        id,
        type,
        name,
        nameKey: name.toLowerCase(),
        sortOrder: 1_000 + i,
      };
    });
  });
  await prisma.lookupValue.createMany({ data });
  return lookups;
}

async function createPeople(
  prisma: PrismaClient,
  lookups: Record<LookupType, string[]>,
  passwordHash: string,
): Promise<
  Pick<Reference, 'officeUsers' | 'approverIds' | 'driverIds' | 'driverUserIds'>
> {
  const driverIds = Array.from({ length: DRIVERS }, () => randomUUID());
  await prisma.driver.createMany({
    data: driverIds.map((id, i) => ({
      id,
      firstName: `${LOAD_TAGS.name}driver`,
      lastName: pad(i + 1, 2),
      birthdate: new Date(Date.UTC(1980, 0, 1 + i * 90)),
      contactNumber: `+63900000${pad(i + 1, 4)}`,
      licenseNumber: `${LOAD_TAGS.license}${pad(i + 1, 4)}`,
      licenseKey: `${LOAD_TAGS.license}${pad(i + 1, 4)}`.replaceAll('-', ''),
      licenseType: i % 3 === 0 ? 'NON_PROFESSIONAL' : 'PROFESSIONAL',
      licenseIssuedOn: dayOf(DAYS - 1 - 3 * 365),
      // Spread expiry so the reminders and license warnings have work to do.
      licenseExpiresOn: dayOf(DAYS - 1 - 30 + i * 9),
      partnerId: i % 4 === 0 ? pick(lookups.PARTNER, i) : null,
    })),
  });
  await prisma.driverLicense.createMany({
    data: driverIds.map((driverId, i) => ({
      driverId,
      expiresOn: dayOf(DAYS - 1 - 30 + i * 9),
    })),
  });

  const officeUsers: Record<string, string[]> = {};
  const approverIds: Record<string, string[]> = {};
  const users: Prisma.UserCreateManyInput[] = [];
  for (const [role, part, count, approvers] of OFFICE_USERS) {
    officeUsers[role] = [];
    approverIds[role] = [];
    for (let i = 0; i < count; i++) {
      const id = randomUUID();
      officeUsers[role].push(id);
      if (i < approvers) approverIds[role].push(id);
      users.push({
        id,
        username: `${LOAD_TAGS.username}${part}.${pad(i + 1, 2)}`,
        passwordHash,
        firstName: LOAD_TAGS.name.trim(),
        lastName: `${part} ${pad(i + 1, 2)}`,
        role,
        canApproveJobOrders: i < approvers,
        departmentId: pick(lookups.DEPARTMENT, i),
      });
    }
  }
  const driverUserIds = driverIds.map((_, i) =>
    i < DRIVER_USERS ? randomUUID() : undefined,
  );
  driverUserIds.forEach((id, i) => {
    if (!id) return;
    users.push({
      id,
      username: `${LOAD_TAGS.username}driver.${pad(i + 1, 2)}`,
      passwordHash,
      firstName: LOAD_TAGS.name.trim(),
      lastName: `driver ${pad(i + 1, 2)}`,
      role: 'DRIVER',
      driverId: driverIds[i],
    });
  });
  await prisma.user.createMany({ data: users });
  return { officeUsers, approverIds, driverIds, driverUserIds };
}

async function createSuppliers(
  prisma: PrismaClient,
): Promise<Pick<Reference, 'vendorIds' | 'mechanicIds' | 'parts'>> {
  const vendorIds = Array.from({ length: VENDORS }, () => randomUUID());
  await prisma.vendor.createMany({
    data: vendorIds.map((id, i) => {
      const name = `${LOAD_TAGS.name}vendor ${pad(i + 1, 2)}`;
      return { id, name, nameKey: name.toLowerCase() };
    }),
  });
  const mechanicIds = Array.from({ length: MECHANICS }, () => randomUUID());
  await prisma.mechanic.createMany({
    data: mechanicIds.map((id, i) => ({
      id,
      firstName: `${LOAD_TAGS.name}mechanic`,
      lastName: pad(i + 1, 2),
    })),
  });
  const parts = Array.from({ length: PARTS }, (_, i) => ({
    id: randomUUID(),
    priceCents: randomInt(random, 200, 5_000) * 100,
    vendorId: pick(vendorIds, i),
  }));
  // Stock and the last price are set after the ledger is written (BR-31).
  await prisma.sparePart.createMany({
    data: parts.map((part, i) => ({
      id: part.id,
      name: `${LOAD_TAGS.name}part ${pad(i + 1, 3)}`,
      unit: 'PIECES',
      source: 'PURCHASED',
      condition: 'NEW',
      minimumStock: '5',
      defaultVendorId: part.vendorId,
    })),
  });
  return { vendorIds, mechanicIds, parts };
}

// ---------- vehicles, compliance, assignments ----------
interface VehiclePlan {
  id: string;
  index: number;
  isCompany: boolean;
  timeline: VehicleTimeline;
}

function planVehicles(): VehiclePlan[] {
  return Array.from(
    { length: COMPANY_VEHICLES + PERSONAL_VEHICLES },
    (_, index) => {
      const isCompany = index < COMPANY_VEHICLES;
      const isAssigned = index < ASSIGNED_VEHICLES;
      const timeline = planVehicleTimeline(random, {
        days: DAYS,
        tripChance: isCompany ? (isAssigned ? 0.8 : 0.2) : 0.9,
        tripKm: isCompany ? [5, 120] : [10, 40],
        fuelEveryKm: 350,
        fuelEveryDays: isCompany ? 14 : 10,
        washEveryDays: isAssigned ? 14 : 30,
        issueChance: 0.03,
        startOdometerKm: randomInt(random, 5_000, 80_000),
      });
      return { id: randomUUID(), index, isCompany, timeline };
    },
  );
}

async function createVehicles(
  prisma: PrismaClient,
  vehicles: VehiclePlan[],
  lookups: Record<LookupType, string[]>,
  statusById: Map<string, DerivedVehicleStatus>,
): Promise<void> {
  const data = vehicles.map(
    ({ id, index, isCompany }): Prisma.VehicleCreateManyInput => {
      const plateNumber = `${LOAD_TAGS.plate}${pad(index + 1, 4)}`;
      const [brand, model] = pick(MODELS, index);
      const common = {
        id,
        plateNumber,
        plateKey: toPlateKey(plateNumber),
        brand,
        model,
      };
      const derivedStatus = statusById.get(id) ?? 'AVAILABLE';
      if (!isCompany)
        return {
          ...common,
          ownership: 'PERSONAL',
          ownerFirstName: LOAD_TAGS.name.trim(),
          ownerLastName: `owner ${pad(index + 1, 4)}`,
          ownerDepartmentId: pick(lookups.DEPARTMENT, index),
          derivedStatus,
        };
      return {
        ...common,
        ownership: 'COMPANY',
        companyId: pick(lookups.VEHICLE_COMPANY, index),
        categoryId: pick(lookups.VEHICLE_CATEGORY, index),
        partnerId: index % 5 === 0 ? pick(lookups.PARTNER, index) : null,
        mvNumber: `LT-MV-${pad(index + 1, 6)}`,
        derivedStatus,
      };
    },
  );
  await insertChunks(data, (chunk) =>
    prisma.vehicle.createMany({ data: chunk }),
  );
}

/** Yearly registration and insurance periods with documents; a few have lapsed. */
async function createCompliance(
  prisma: PrismaClient,
  vehicles: VehiclePlan[],
  uploadedById: string,
): Promise<void> {
  const rows: Rows = { files: [], checklists: [], fuel: [], washes: [] };
  const periods: Prisma.CompliancePeriodCreateManyInput[] = [];
  for (const vehicle of vehicles) {
    for (const type of ['REGISTRATION', 'INSURANCE'] as const) {
      // Stagger start dates so expiries spread over the year.
      let start = -randomInt(random, 0, 364);
      const hasLapsed = vehicle.index % 25 === 0;
      while (start <= DAYS - 1 - (hasLapsed ? 400 : 0)) {
        const documentFileId = fileRow(rows, {
          category: 'COMPLIANCE_DOCUMENT',
          uploadedById,
          createdAt: at(Math.max(start, 0), 9 * 60),
        });
        periods.push({
          vehicleId: vehicle.id,
          type,
          referenceNumber: `LT-${type.slice(0, 3)}-${pad(vehicle.index + 1, 4)}-${String(start + 365)}`,
          startDate: dayOf(start),
          endDate: dayOf(start + 365),
          documentFileId,
        });
        start += 365;
      }
    }
  }
  await insertChunks(rows.files, (data) => prisma.file.createMany({ data }));
  await insertChunks(periods, (data) =>
    prisma.compliancePeriod.createMany({ data }),
  );
}

const YEAR_BLOCKS = Math.ceil(DAYS / 365);
/** Assigned vehicles rotate drivers once a year, so no driver has two vehicles at once. */
const driverIndexFor = (vehicleIndex: number, dayIndex: number): number =>
  vehicleIndex < ASSIGNED_VEHICLES
    ? (vehicleIndex + Math.min(Math.floor(dayIndex / 365), YEAR_BLOCKS - 1)) %
      DRIVERS
    : vehicleIndex % DRIVERS;

async function createAssignments(
  prisma: PrismaClient,
  vehicles: VehiclePlan[],
  ref: Reference,
): Promise<void> {
  const fleetId = ref.officeUsers.FLEET_OFFICER[0];
  const data = vehicles.slice(0, ASSIGNED_VEHICLES).flatMap((vehicle) =>
    Array.from({ length: YEAR_BLOCKS }, (_, block) => {
      const isCurrent = block === YEAR_BLOCKS - 1;
      return {
        driverId: ref.driverIds[driverIndexFor(vehicle.index, block * 365)],
        vehicleId: vehicle.id,
        startedAt: at(block * 365, 8 * 60),
        startedById: fleetId,
        endedAt: isCurrent ? null : at((block + 1) * 365, 7 * 60),
        endedById: isCurrent ? null : fleetId,
        endReason: isCurrent ? null : 'Yearly rotation',
      };
    }),
  );
  await prisma.assignment.createMany({ data });
}

// ---------- job orders and stock ----------
interface JobOrderPlan {
  id: string;
  vehicleIndex: number;
  dayIndex: number;
  year: number;
  serviceType: ServiceType;
  status: JobOrderStatus;
  lines: Array<{
    sparePartIndex?: number;
    quantity: number;
    priceCents: number;
  }>;
  otherCents: number;
}

const OPEN_STATUSES: JobOrderStatus[] = [
  'DRAFT',
  'FOR_APPROVAL',
  'APPROVED',
  'IN_PROGRESS',
  'ON_HOLD',
  'COMPLETED',
];
const RECENT_DAYS = 45;

function planJobOrders(
  vehicles: VehiclePlan[],
  ref: Reference,
): JobOrderPlan[] {
  const plans: JobOrderPlan[] = [];
  for (const vehicle of vehicles.filter((v) => v.isCompany)) {
    const days: number[] = [];
    for (
      let day = randomInt(random, 0, 60);
      day < DAYS;
      day += randomInt(random, 40, 80)
    )
      days.push(day);
    days.forEach((dayIndex, i) => {
      const isLast = i === days.length - 1;
      const status: JobOrderStatus =
        isLast && dayIndex >= DAYS - RECENT_DAYS
          ? pick(OPEN_STATUSES, randomInt(random, 0, OPEN_STATUSES.length - 1))
          : random() < 0.92
            ? 'COMPLETED'
            : 'CANCELLED';
      plans.push({
        id: randomUUID(),
        vehicleIndex: vehicle.index,
        dayIndex,
        year: dayOf(dayIndex).getUTCFullYear(),
        serviceType: random() < 0.4 ? 'REPAIR' : 'MAINTENANCE',
        status,
        lines: Array.from({ length: randomInt(random, 1, 3) }, () => {
          const sparePartIndex =
            random() < 0.5 ? randomInt(random, 0, PARTS - 1) : undefined;
          return {
            sparePartIndex,
            quantity: randomInt(random, 1, 4),
            priceCents:
              sparePartIndex === undefined
                ? randomInt(random, 100, 3_000) * 100
                : ref.parts[sparePartIndex].priceCents,
          };
        }),
        otherCents: randomInt(random, 0, 30) * 10_000,
      });
    });
  }
  return plans;
}

/** The statuses a job order passed through, oldest first, with the action into each. */
function jobOrderPath(
  status: JobOrderStatus,
): Array<[JobOrderAction, JobOrderStatus]> {
  const steps: Array<[JobOrderAction, JobOrderStatus]> = [
    ['CREATE', 'DRAFT'],
    ['SUBMIT', 'FOR_APPROVAL'],
    ['APPROVE', 'APPROVED'],
    ['START', 'IN_PROGRESS'],
  ];
  if (status === 'CANCELLED')
    return [...steps.slice(0, 2), ['CANCEL', 'CANCELLED']];
  if (status === 'ON_HOLD') return [...steps, ['HOLD', 'ON_HOLD']];
  if (status === 'COMPLETED') return [...steps, ['COMPLETE', 'COMPLETED']];
  return steps.slice(0, steps.findIndex(([, to]) => to === status) + 1);
}

async function createJobOrders(
  prisma: PrismaClient,
  vehicles: VehiclePlan[],
  ref: Reference,
  plans: JobOrderPlan[],
): Promise<{ plans: JobOrderPlan[]; completedOn: Map<string, number> }> {
  const counters = await prisma.documentCounter.findMany({
    where: { type: 'JOB_ORDER' },
  });
  const numbered = assignJobOrderNumbers(
    plans,
    new Map(counters.map((counter) => [counter.year, counter.lastValue])),
  );
  const makerId = ref.officeUsers.MAINTENANCE_OFFICER[2];
  const approverId = ref.approverIds.FLEET_OFFICER[0];
  const completedOn = new Map<string, number>();
  const jobOrders: Prisma.JobOrderCreateManyInput[] = [];
  const materials: Prisma.JobOrderMaterialCreateManyInput[] = [];
  const events: Prisma.JobOrderEventCreateManyInput[] = [];

  for (const plan of numbered) {
    const path = jobOrderPath(plan.status).map(([, to]) => to);
    const reached = (status: JobOrderStatus): boolean => path.includes(status);
    const startDay = lastDay(plan.dayIndex + 1);
    const doneDay = lastDay(plan.dayIndex + randomInt(random, 2, 7));
    const materialsCents = plan.lines.reduce(
      (sum, line) => sum + line.quantity * line.priceCents,
      0,
    );
    if (plan.status === 'COMPLETED') completedOn.set(plan.id, doneDay);
    const vehicle = vehicles[plan.vehicleIndex];

    jobOrders.push({
      id: plan.id,
      number: plan.number,
      numberYear: plan.year,
      numberSeq: plan.numberSeq,
      serviceType: plan.serviceType,
      status: plan.status,
      vehicleId: vehicle.id,
      driverId: ref.driverIds[driverIndexFor(plan.vehicleIndex, plan.dayIndex)],
      mechanicId: reached('IN_PROGRESS')
        ? pick(ref.mechanicIds, plan.vehicleIndex)
        : null,
      dateRequested: dayOf(plan.dayIndex),
      dateStarted: reached('IN_PROGRESS') ? dayOf(startDay) : null,
      dateCompleted: plan.status === 'COMPLETED' ? dayOf(doneDay) : null,
      complaint:
        plan.serviceType === 'REPAIR'
          ? 'Brakes squeak when stopping'
          : 'Scheduled preventive maintenance',
      diagnosis: reached('IN_PROGRESS')
        ? 'Worn parts found on inspection'
        : null,
      workDescription:
        plan.status === 'COMPLETED'
          ? 'Replaced worn parts and road tested'
          : null,
      materialsCost: formatCents(materialsCents),
      otherCost: formatCents(plan.otherCents),
      totalCost: formatCents(materialsCents + plan.otherCents),
      holdReason: plan.status === 'ON_HOLD' ? 'Waiting for parts' : null,
      cancelReason: plan.status === 'CANCELLED' ? 'Request withdrawn' : null,
      submittedById: reached('FOR_APPROVAL') ? makerId : null,
      submittedAt: reached('FOR_APPROVAL') ? at(plan.dayIndex, 9 * 60) : null,
      approvedById: reached('APPROVED') ? approverId : null,
      approvedAt: reached('APPROVED') ? at(startDay, 8 * 60) : null,
      completedById: plan.status === 'COMPLETED' ? makerId : null,
      completedAt: plan.status === 'COMPLETED' ? at(doneDay, 16 * 60) : null,
      createdById: makerId,
      createdAt: at(plan.dayIndex, 8 * 60),
    });
    plan.lines.forEach((line, i) => {
      const part =
        line.sparePartIndex === undefined
          ? undefined
          : ref.parts[line.sparePartIndex];
      materials.push({
        jobOrderId: plan.id,
        lineNo: i + 1,
        description: part
          ? `${LOAD_TAGS.name}part ${pad((line.sparePartIndex ?? 0) + 1, 3)}`
          : 'Shop supplies',
        quantity: String(line.quantity),
        unit: 'pc',
        unitPrice: formatCents(line.priceCents),
        lineTotal: formatCents(line.quantity * line.priceCents),
        sparePartId: part?.id ?? null,
      });
    });
    let from: JobOrderStatus | null = null;
    jobOrderPath(plan.status).forEach(([action, to], i) => {
      const eventDay =
        to === 'COMPLETED' ? doneDay : i < 2 ? plan.dayIndex : startDay;
      events.push({
        jobOrderId: plan.id,
        action,
        fromStatus: from,
        toStatus: to,
        actorId: action === 'APPROVE' ? approverId : makerId,
        createdAt: at(eventDay, 8 * 60 + i * 10),
      });
      from = to;
    });
  }

  await insertChunks(jobOrders, (data) => prisma.jobOrder.createMany({ data }));
  await insertChunks(materials, (data) =>
    prisma.jobOrderMaterial.createMany({ data }),
  );
  await insertChunks(events, (data) =>
    prisma.jobOrderEvent.createMany({ data }),
  );
  await saveCounters(prisma, numbered);
  return { plans, completedOn };
}

async function saveCounters(
  prisma: PrismaClient,
  numbered: Array<{ year: number; numberSeq: number }>,
): Promise<void> {
  const lastByYear = new Map<number, number>();
  for (const { year, numberSeq } of numbered)
    lastByYear.set(year, Math.max(lastByYear.get(year) ?? 0, numberSeq));
  await Promise.all(
    [...lastByYear].map(([year, lastValue]) =>
      prisma.documentCounter.upsert({
        where: { type_year: { type: 'JOB_ORDER', year } },
        create: { type: 'JOB_ORDER', year, lastValue },
        update: { lastValue },
      }),
    ),
  );
}

/** Monthly receipts per part, plus an issue for each part line of a completed job order. */
async function createStock(
  prisma: PrismaClient,
  vehicles: VehiclePlan[],
  ref: Reference,
  jobOrders: { plans: JobOrderPlan[]; completedOn: Map<string, number> },
): Promise<void> {
  const createdById = ref.officeUsers.MAINTENANCE_OFFICER[3];
  const issues = new Map<
    number,
    Array<{ dayIndex: number; quantity: number; key: string }>
  >();
  const issueInfo = new Map<
    string,
    { vehicleId: string; jobOrderId: string }
  >();
  for (const plan of jobOrders.plans) {
    const doneDay = jobOrders.completedOn.get(plan.id);
    if (doneDay === undefined) continue;
    plan.lines.forEach((line, i) => {
      if (line.sparePartIndex === undefined) return;
      const key = `${plan.id}:${String(i)}`;
      issueInfo.set(key, {
        vehicleId: vehicles[plan.vehicleIndex].id,
        jobOrderId: plan.id,
      });
      const list = issues.get(line.sparePartIndex) ?? [];
      list.push({ dayIndex: doneDay, quantity: line.quantity, key });
      issues.set(line.sparePartIndex, list);
    });
  }

  const movements: Prisma.StockMovementCreateManyInput[] = [];
  const finalStock: string[] = [];
  ref.parts.forEach((part, index) => {
    const ledger = planStockLedger(issues.get(index) ?? [], {
      days: DAYS,
      receiveEveryDays: 30,
      receiveQuantity: 10,
    });
    for (const entry of ledger) {
      const info =
        entry.key === undefined ? undefined : issueInfo.get(entry.key);
      movements.push({
        sparePartId: part.id,
        type: entry.type,
        quantityChange: String(entry.quantityChange),
        stockAfter: String(entry.stockAfter),
        movementDate: dayOf(entry.dayIndex),
        unitPrice:
          entry.type === 'RECEIVED' ? formatCents(part.priceCents) : null,
        vendorId: entry.type === 'RECEIVED' ? part.vendorId : null,
        vehicleId: info?.vehicleId ?? null,
        jobOrderId: info?.jobOrderId ?? null,
        reference:
          entry.type === 'RECEIVED'
            ? `LT-DR-${pad(index + 1, 3)}-${String(entry.dayIndex)}`
            : null,
        createdById,
        createdAt: at(entry.dayIndex, 10 * 60),
      });
    }
    finalStock.push(String(ledger.at(-1)?.stockAfter ?? 0));
  });
  await insertChunks(movements, (data) =>
    prisma.stockMovement.createMany({ data }),
  );
  // The ledger sum is the stock (BR-31); the cached column must match it.
  await prisma.$transaction(
    ref.parts.map((part, index) =>
      prisma.sparePart.update({
        where: { id: part.id },
        data: {
          currentStock: finalStock[index],
          lastUnitPrice: formatCents(part.priceCents),
        },
      }),
    ),
  );
}

// ---------- trips, fuel, washes ----------
const INSPECTION_KEYS = [
  'brakes',
  'lights',
  'oil',
  'water',
  'battery',
  'air',
  'gas',
  'engine',
  'tires',
  'tools',
  'self',
] as const;
const ALL_GOOD = Object.fromEntries(
  INSPECTION_KEYS.map((key) => [key, 'GOOD']),
) as Record<(typeof INSPECTION_KEYS)[number], InspectionResult>;

function addChecklists(rows: Rows, vehicle: VehiclePlan, ref: Reference): void {
  const { trips } = vehicle.timeline;
  const site = ref.lookups.SITE_AREA;
  trips.forEach((trip, i) => {
    const driverIndex = driverIndexFor(vehicle.index, trip.dayIndex);
    const createdById =
      ref.driverUserIds[driverIndex] ?? ref.officeUsers.MAINTENANCE_OFFICER[0];
    const startedAt = at(trip.dayIndex, trip.startMinute);
    // Every tenth vehicle still has its last trip open (BR-27 allows one).
    const isOpen = i === trips.length - 1 && vehicle.index % 10 === 0;
    const completedAt = new Date(
      startedAt.getTime() + trip.durationMinutes * MINUTE_MS,
    );
    rows.checklists.push({
      ...ALL_GOOD,
      ...(trip.hasIssues
        ? ({ brakes: 'FOR_REPAIR', tires: 'BAD' } as const)
        : {}),
      vehicleId: vehicle.id,
      driverId: ref.driverIds[driverIndex],
      startedAt,
      originSiteId: pick(site, vehicle.index + i),
      destinationSiteId: pick(site, vehicle.index + i + 1),
      status: isOpen ? 'OPEN' : 'COMPLETED',
      odometerIn: formatTenths(trip.odometerIn),
      odometerInPhotoId: fileRow(rows, {
        category: 'ODOMETER_PHOTO',
        uploadedById: createdById,
        createdAt: startedAt,
      }),
      odometerOut: isOpen
        ? null
        : formatTenths(trip.odometerIn + trip.distance),
      odometerOutPhotoId: isOpen
        ? null
        : fileRow(rows, {
            category: 'ODOMETER_PHOTO',
            uploadedById: createdById,
            createdAt: completedAt,
          }),
      distance: isOpen ? null : formatTenths(trip.distance),
      completedAt: isOpen ? null : completedAt,
      hasIssues: trip.hasIssues,
      remarks: trip.hasIssues ? 'Brakes need checking' : 'Routine trip',
      createdById,
      createdAt: startedAt,
    });
  });
}

function addFuel(rows: Rows, vehicle: VehiclePlan, ref: Reference): void {
  vehicle.timeline.fuels.forEach((fuel, i) => {
    const actualCents = fuelCents(fuel);
    const isRecent = fuel.dayIndex >= DAYS - 30;
    rows.fuel.push({
      purchaseDate: dayOf(fuel.dayIndex),
      consumerType: 'VEHICLE',
      vehicleId: vehicle.id,
      odometer: formatTenths(fuel.odometer),
      poNumber: `LT-PO-${pad(vehicle.index + 1, 4)}-${pad(i + 1, 4)}`,
      poAmount: formatCents(purchaseOrderCents(actualCents)),
      actualAmount: formatCents(actualCents),
      liters: formatMilliliters(fuel.milliliters),
      salesInvoice:
        isRecent && i % 5 === 0
          ? null
          : `LT-SI-${pad(vehicle.index + 1, 4)}-${pad(i + 1, 4)}`,
      fuelStationId: pick(ref.lookups.FUEL_STATION, vehicle.index + i),
      departmentId: pick(ref.lookups.DEPARTMENT, vehicle.index),
      siteAreaId: pick(ref.lookups.SITE_AREA, vehicle.index + i),
      driverId: vehicle.isCompany
        ? ref.driverIds[driverIndexFor(vehicle.index, fuel.dayIndex)]
        : null,
      createdAt: at(fuel.dayIndex, 12 * 60),
    });
  });
}

function addWashes(rows: Rows, vehicle: VehiclePlan, ref: Reference): void {
  for (const dayIndex of vehicle.timeline.washDays) {
    const driverIndex = driverIndexFor(vehicle.index, dayIndex);
    const createdById =
      ref.driverUserIds[driverIndex] ?? ref.officeUsers.MAINTENANCE_OFFICER[0];
    const createdAt = at(dayIndex, 15 * 60);
    rows.washes.push({
      vehicleId: vehicle.id,
      driverId: ref.driverIds[driverIndex],
      washDate: dayOf(dayIndex),
      location: `${LOAD_TAGS.name}wash bay`,
      photoFileId: fileRow(rows, {
        category: 'CAR_WASH_PHOTO',
        uploadedById: createdById,
        createdAt,
      }),
      createdById,
      createdAt,
    });
  }
}

function addContainerFuel(rows: Rows, ref: Reference): void {
  ref.lookups.CONTAINER.forEach((containerId, c) => {
    for (let dayIndex = c; dayIndex < DAYS; dayIndex += 7) {
      const fuel = {
        dayIndex,
        odometer: 0,
        milliliters: randomInt(random, 50, 200) * 1000,
        centsPerLiter: randomInt(random, 5_500, 7_200),
      };
      const actualCents = fuelCents(fuel);
      rows.fuel.push({
        purchaseDate: dayOf(dayIndex),
        consumerType: 'CONTAINER',
        containerId,
        poNumber: `LT-PO-C${String(c + 1)}-${String(dayIndex)}`,
        poAmount: formatCents(purchaseOrderCents(actualCents)),
        actualAmount: formatCents(actualCents),
        liters: formatMilliliters(fuel.milliliters),
        salesInvoice: `LT-SI-C${String(c + 1)}-${String(dayIndex)}`,
        fuelStationId: pick(ref.lookups.FUEL_STATION, c),
        departmentId: pick(ref.lookups.DEPARTMENT, c),
        siteAreaId: pick(ref.lookups.SITE_AREA, c),
        createdAt: at(dayIndex, 11 * 60),
      });
    }
  });
}

async function createActivity(
  prisma: PrismaClient,
  vehicles: VehiclePlan[],
  ref: Reference,
): Promise<number> {
  const rows: Rows = { files: [], checklists: [], fuel: [], washes: [] };
  let checklists = 0;
  for (const vehicle of vehicles) {
    if (vehicle.isCompany) {
      addChecklists(rows, vehicle, ref);
      addWashes(rows, vehicle, ref);
    }
    addFuel(rows, vehicle, ref);
    checklists += vehicle.isCompany ? vehicle.timeline.trips.length : 0;
    // Flush every 10 vehicles to keep memory flat.
    if (vehicle.index % 10 === 9) await flush(prisma, rows);
  }
  addContainerFuel(rows, ref);
  await flush(prisma, rows);
  return checklists;
}

// ---------- run ----------
function vehicleStatuses(
  vehicles: VehiclePlan[],
  jobOrders: JobOrderPlan[],
): Map<string, DerivedVehicleStatus> {
  const open = new Map<number, ServiceType[]>();
  for (const plan of jobOrders)
    if ((workStatuses as readonly string[]).includes(plan.status))
      open.set(plan.vehicleIndex, [
        ...(open.get(plan.vehicleIndex) ?? []),
        plan.serviceType,
      ]);
  return new Map(
    vehicles.map((v) => [
      v.id,
      deriveStatus({
        hasCurrentDriver: v.index < ASSIGNED_VEHICLES,
        openJobOrderTypes: open.get(v.index) ?? [],
      }),
    ]),
  );
}

async function seed(prisma: PrismaClient, password: string): Promise<void> {
  const existing = await prisma.user.count({
    where: { username: { startsWith: LOAD_TAGS.username } },
  });
  if (existing > 0)
    throw new Error('Load-test data already exists. Run db:wipe:volume first.');

  const started = Date.now();
  const passwordHash = await hash(password, { type: argon2id });
  const lookups = await createLookups(prisma);
  const people = await createPeople(prisma, lookups, passwordHash);
  const suppliers = await createSuppliers(prisma);
  const ref: Reference = { lookups, ...people, ...suppliers };
  const vehicles = planVehicles();
  const jobOrderPlans = planJobOrders(vehicles, ref);
  // Status needs the job orders, but job orders need the vehicle rows: plan first, insert after.
  await createVehicles(
    prisma,
    vehicles,
    lookups,
    vehicleStatuses(vehicles, jobOrderPlans),
  );
  await createCompliance(prisma, vehicles, ref.officeUsers.FLEET_OFFICER[0]);
  await createAssignments(prisma, vehicles, ref);
  const jobOrders = await createJobOrders(prisma, vehicles, ref, jobOrderPlans);
  await createStock(prisma, vehicles, ref, jobOrders);
  const checklists = await createActivity(prisma, vehicles, ref);
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(
    `Volume seed done in ${String(seconds)} s: ${String(vehicles.length)} vehicles, ${String(OFFICE_USERS.reduce((sum, [, , count]) => sum + count, DRIVER_USERS))} users, ` +
      `${String(jobOrders.plans.length)} job orders, ${String(checklists)} checklists.`,
  );
}

if (args.wipe) {
  const client = new Client({ connectionString: env.LOAD_DATABASE_URL });
  await client.connect();
  try {
    await wipeVolumeData(client);
    console.log('Load-test data wiped.');
  } finally {
    await client.end();
  }
} else {
  const prisma = createPrismaClient(env.LOAD_DATABASE_URL);
  try {
    await seed(prisma, env.LOAD_SEED_PASSWORD ?? '');
  } finally {
    await prisma.$disconnect();
  }
}
