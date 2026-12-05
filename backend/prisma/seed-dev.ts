/**
 * Development-only test data: one account per role and one record per scenario,
 * so every M0–M3 flow can be tried by hand. Run after `prisma migrate reset`:
 * `pnpm run db:seed:dev`. Refuses to run twice or in production.
 */
import { randomUUID } from 'node:crypto';
import '../../scripts/api-env.mjs';
import { loadRootEnv } from '../../scripts/root-env.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { argon2id, hash } from 'argon2';
import { z } from 'zod';
import { getNewPasswordSchema } from '../src/auth/password.js';
import { manilaDate } from '../src/compliance/compliance-status.js';
import { postgresUrlSchema } from '../src/config/postgres-url.js';
import { Prisma } from '../src/generated/prisma/client.js';
import type {
  ComplianceType,
  FileCategory,
  JobOrderAction,
  JobOrderStatus,
  LicenseType,
  LookupType,
  ManualVehicleStatus,
  PartCondition,
  PartSource,
  PartUnit,
  ServiceType,
  StockMovementType,
  UserRole,
} from '../src/generated/prisma/enums.js';
import { workStatuses } from '../src/job-orders/job-order-transitions.js';
import { createPrismaClient } from '../src/prisma/prisma-client.js';
import { deriveStatus, toPlateKey } from '../src/vehicles/vehicle-status.js';

type Tx = Prisma.TransactionClient;

loadRootEnv(['SEED_TEST_PASSWORD']);

const envResult = z
  .object({
    NODE_ENV: z.string().optional(),
    DATABASE_URL: postgresUrlSchema,
    UPLOADS_DIR: z.string().min(1),
    SEED_TEST_PASSWORD: z.string().min(1),
  })
  .safeParse(process.env);
if (!envResult.success) {
  const fields = envResult.error.issues.map(({ path }) => path.join('.'));
  throw new Error(`Invalid dev seed settings: ${fields.join(', ')}`);
}
const env = envResult.data;
if (env.NODE_ENV === 'production')
  throw new Error('The dev seed never runs in production.');

// ---------- dates ----------
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const TODAY = manilaDate(new Date());
/** A calendar day relative to today (Asia/Manila), as a UTC-midnight Date for @db.Date. */
const day = (offset: number): Date =>
  new Date(Date.parse(TODAY) + offset * DAY_MS);
/** 10:00 Manila on that day. */
const at = (offset: number, hour = 0): Date =>
  new Date(day(offset).getTime() + (2 + hour) * HOUR_MS);

// ---------- placeholder files ----------
const PLACEHOLDER_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const PLACEHOLDER_PDF = buildPdf('Ignition placeholder document (dev seed)');

function buildPdf(text: string): Buffer {
  const content = `BT /F1 18 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${String(content.length)} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (const [index, object] of objects.entries()) {
    offsets.push(body.length);
    body += `${String(index + 1)} 0 obj\n${object}\nendobj\n`;
  }
  const xref = body.length;
  const size = String(objects.length + 1);
  body += `xref\n0 ${size}\n0000000000 65535 f \n`;
  body += offsets
    .map((o) => `${String(o).padStart(10, '0')} 00000 n \n`)
    .join('');
  body += `trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${String(xref)}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

// ---------- shared context ----------
interface Ctx {
  tx: Tx;
  users: Map<string, string>;
  lookups: Map<string, string>;
  vehicles: Map<string, string>;
  drivers: Map<string, string>;
  parts: Map<string, string>;
  vendors: Map<string, string>;
  mechanics: Map<string, string>;
  jobOrders: Map<string, string>;
  vehicleOdometers: Map<string, number>;
  files: { storageKey: string; data: Buffer }[];
}

function get(map: Map<string, string>, key: string): string {
  const value = map.get(key);
  if (value === undefined) throw new Error(`Dev seed: unknown key ${key}`);
  return value;
}
const lookup = (ctx: Ctx, type: LookupType, name: string): string =>
  get(ctx.lookups, `${type}:${name.toLowerCase()}`);

async function createFile(
  ctx: Ctx,
  category: FileCategory,
  originalName: string,
  uploader: string,
): Promise<string> {
  const isPdf = originalName.endsWith('.pdf');
  const data = isPdf ? PLACEHOLDER_PDF : PLACEHOLDER_PNG;
  const storageKey = `${category}/${randomUUID()}`;
  ctx.files.push({ storageKey, data });
  const file = await ctx.tx.file.create({
    data: {
      category,
      storageKey,
      originalName,
      mimeType: isPdf ? 'application/pdf' : 'image/png',
      sizeBytes: data.length,
      uploadedById: get(ctx.users, uploader),
    },
    select: { id: true },
  });
  return file.id;
}

// ---------- accounts ----------
interface AccountSpec {
  username: string;
  role: UserRole;
  firstName: string;
  lastName: string;
  department?: string;
  canApprove?: boolean;
  isActive?: boolean;
  driver?: string;
}

const ACCOUNTS: AccountSpec[] = [
  {
    username: 'admin.test',
    role: 'ADMIN',
    firstName: 'Ada',
    lastName: 'Admin',
    department: 'Admin',
    canApprove: true,
  },
  // J9 creates Driver logins as this Admin, so J1 can change admin.test's password in parallel.
  {
    username: 'users.admin.test',
    role: 'ADMIN',
    firstName: 'Uma',
    lastName: 'Admin',
    department: 'Admin',
  },
  {
    username: 'fleet.test',
    role: 'FLEET_OFFICER',
    firstName: 'Fe',
    lastName: 'Fleet',
    department: 'Admin',
  },
  {
    username: 'fleet.approver.test',
    role: 'FLEET_OFFICER',
    firstName: 'Faye',
    lastName: 'Approver',
    department: 'Admin',
    canApprove: true,
  },
  {
    username: 'maint.test',
    role: 'MAINTENANCE_OFFICER',
    firstName: 'Mario',
    lastName: 'Maint',
    department: 'Motorpool',
  },
  {
    username: 'maint.approver.test',
    role: 'MAINTENANCE_OFFICER',
    firstName: 'Mila',
    lastName: 'Approver',
    department: 'Motorpool',
    canApprove: true,
  },
  {
    username: 'viewer.test',
    role: 'VIEWER',
    firstName: 'Vic',
    lastName: 'Viewer',
    department: 'Executive',
  },
  {
    username: 'viewer.approver.test',
    role: 'VIEWER',
    firstName: 'Vera',
    lastName: 'Approver',
    department: 'Executive',
    canApprove: true,
  },
  {
    username: 'inactive.test',
    role: 'FLEET_OFFICER',
    firstName: 'Ian',
    lastName: 'Inactive',
    department: 'Admin',
    isActive: false,
  },
  {
    username: 'driver.assigned.test',
    role: 'DRIVER',
    firstName: 'Andres',
    lastName: 'Villanueva',
    driver: 'assigned',
  },
  {
    username: 'driver.pool.test',
    role: 'DRIVER',
    firstName: 'Carlo',
    lastName: 'Mendoza',
    driver: 'pool',
  },
];

async function createAccounts(
  ctx: Ctx,
  accounts: AccountSpec[],
  passwordHash: string,
): Promise<void> {
  for (const account of accounts) {
    const user = await ctx.tx.user.create({
      data: {
        username: account.username,
        passwordHash,
        firstName: account.firstName,
        lastName: account.lastName,
        email: `${account.username}@example.com`,
        role: account.role,
        departmentId: account.department
          ? lookup(ctx, 'DEPARTMENT', account.department)
          : null,
        canApproveJobOrders: account.canApprove ?? false,
        isActive: account.isActive ?? true,
        driverId: account.driver ? get(ctx.drivers, account.driver) : null,
      },
      select: { id: true },
    });
    ctx.users.set(account.username, user.id);
  }
}

// ---------- lookups ----------
const EXTRA_LOOKUPS: { type: LookupType; name: string }[] = [
  { type: 'VEHICLE_COMPANY', name: 'Eastern Mindoro Fleet Services' },
  { type: 'VEHICLE_COMPANY', name: 'Mindoro Logistics Cooperative' },
  { type: 'CONTAINER', name: 'Generator tank - Calapan' },
];

async function loadLookups(ctx: Ctx): Promise<void> {
  await ctx.tx.lookupValue.createMany({
    skipDuplicates: true,
    data: EXTRA_LOOKUPS.map(({ type, name }, sortOrder) => ({
      type,
      name,
      nameKey: name.toLowerCase(),
      sortOrder,
    })),
  });
  const rows = await ctx.tx.lookupValue.findMany({
    select: { id: true, type: true, nameKey: true },
  });
  for (const row of rows) ctx.lookups.set(`${row.type}:${row.nameKey}`, row.id);
}

// ---------- vehicles and compliance ----------
type Coverage =
  'active' | 'expiring' | 'expired' | 'upcoming' | 'missing' | 'voided';

interface VehicleSpec {
  plate: string;
  brand: string;
  model: string;
  category?: string;
  company?: string;
  partner?: string;
  manual?: { status: ManualVehicleStatus; reason: string };
  owner?: { first: string; last: string; department: string };
  registration?: Coverage;
  insurance?: Coverage;
}

const VEHICLES: VehicleSpec[] = [
  {
    plate: 'NCA 4182',
    brand: 'Mitsubishi',
    model: 'L300',
    category: 'L300',
    partner: 'MYFI',
    registration: 'active',
    insurance: 'active',
  },
  {
    plate: 'NCB 2917',
    brand: 'Toyota',
    model: 'Lite Ace',
    category: 'Lite Ace',
    partner: 'MYFI',
    registration: 'active',
    insurance: 'active',
  },
  {
    plate: 'NCC 7351',
    brand: 'Suzuki',
    model: 'Carry',
    category: 'Others',
    registration: 'expiring',
    insurance: 'active',
  },
  {
    plate: 'NCD 6048',
    brand: 'Mitsubishi',
    model: 'L300',
    category: 'L300',
    registration: 'active',
    insurance: 'expired',
  },
  {
    plate: 'NCE 2196',
    brand: 'Bajaj',
    model: 'RE',
    category: 'Toktok',
    registration: 'missing',
    insurance: 'active',
  },
  {
    plate: 'NCF 8543',
    brand: 'Toyota',
    model: 'Lite Ace',
    category: 'Lite Ace',
    registration: 'upcoming',
    insurance: 'upcoming',
  },
  {
    plate: 'NCG 3902',
    brand: 'Isuzu',
    model: 'Traviz',
    category: 'Others',
    partner: 'JK2L2',
    registration: 'voided',
    insurance: 'active',
  },
  {
    plate: 'NCH 1375',
    brand: 'Mitsubishi',
    model: 'L300',
    category: 'L300',
    registration: 'active',
    insurance: 'active',
  },
  {
    plate: 'NCJ 5924',
    brand: 'Toyota',
    model: 'Hilux',
    category: 'Others',
    registration: 'active',
    insurance: 'active',
    manual: {
      status: 'OUT_OF_SERVICE',
      reason: 'Waiting for body repair quotation.',
    },
  },
  {
    plate: 'NCK 4681',
    brand: 'Suzuki',
    model: 'Multicab',
    category: 'Others',
    registration: 'expired',
    insurance: 'expired',
    manual: { status: 'DISPOSED', reason: 'Sold at auction.' },
  },
  {
    plate: 'NCL 7620',
    brand: 'Bajaj',
    model: 'RE',
    category: 'Toktok',
    registration: 'active',
    insurance: 'expiring',
    manual: { status: 'FOR_DISPOSAL', reason: 'Beyond economical repair.' },
  },
  {
    plate: 'NCM 2438',
    brand: 'Toyota',
    model: 'Lite Ace',
    category: 'Lite Ace',
    company: 'Mindoro Logistics Cooperative',
    registration: 'active',
    insurance: 'active',
  },
  {
    plate: 'NAA 5816',
    brand: 'Honda',
    model: 'City',
    owner: { first: 'Paolo', last: 'Ramos', department: 'Sales' },
  },
  {
    plate: 'NAA 9264',
    brand: 'Toyota',
    model: 'Vios',
    owner: { first: 'Pia', last: 'Dela Cruz', department: 'Technical' },
  },
];

/** [startOffset, endOffset, voided?] periods for each coverage scenario. */
const COVERAGE: Record<Coverage, [number, number, boolean?][]> = {
  active: [[-200, 165]],
  expiring: [[-355, 10]],
  expired: [[-385, -20]],
  upcoming: [[5, 370]],
  missing: [],
  voided: [
    [-300, 65, true],
    [-300, 300],
  ],
};

async function createVehicles(ctx: Ctx): Promise<void> {
  for (const spec of VEHICLES) {
    const isPersonal = spec.owner !== undefined;
    const vehicle = await ctx.tx.vehicle.create({
      data: {
        ownership: isPersonal ? 'PERSONAL' : 'COMPANY',
        plateNumber: spec.plate,
        plateKey: toPlateKey(spec.plate),
        brand: spec.brand,
        model: spec.model,
        companyId: isPersonal
          ? null
          : lookup(
              ctx,
              'VEHICLE_COMPANY',
              spec.company ?? 'Eastern Mindoro Fleet Services',
            ),
        categoryId: spec.category
          ? lookup(ctx, 'VEHICLE_CATEGORY', spec.category)
          : null,
        partnerId: spec.partner ? lookup(ctx, 'PARTNER', spec.partner) : null,
        mvNumber: isPersonal ? null : `MV-${toPlateKey(spec.plate)}`,
        orNumber: isPersonal ? null : `OR-${toPlateKey(spec.plate)}`,
        ownerFirstName: spec.owner?.first ?? null,
        ownerLastName: spec.owner?.last ?? null,
        ownerDepartmentId: spec.owner
          ? lookup(ctx, 'DEPARTMENT', spec.owner.department)
          : null,
        manualStatus: spec.manual?.status ?? null,
        manualStatusReason: spec.manual?.reason ?? null,
        manualStatusSetAt: spec.manual ? at(-14) : null,
      },
      select: { id: true },
    });
    ctx.vehicles.set(spec.plate, vehicle.id);
    if (spec.registration)
      await createPeriods(ctx, spec.plate, 'REGISTRATION', spec.registration);
    if (spec.insurance)
      await createPeriods(ctx, spec.plate, 'INSURANCE', spec.insurance);
  }
}

async function createPeriods(
  ctx: Ctx,
  plate: string,
  type: ComplianceType,
  coverage: Coverage,
): Promise<void> {
  const prefix = type === 'REGISTRATION' ? 'REG' : 'INS';
  for (const [index, [start, end, isVoided]] of COVERAGE[coverage].entries()) {
    const documentFileId = await createFile(
      ctx,
      'COMPLIANCE_DOCUMENT',
      `${prefix.toLowerCase()}-${toPlateKey(plate)}.pdf`,
      'fleet.test',
    );
    await ctx.tx.compliancePeriod.create({
      data: {
        vehicleId: get(ctx.vehicles, plate),
        type,
        referenceNumber: `${prefix}-${toPlateKey(plate)}-${String(index + 1)}`,
        startDate: day(start),
        endDate: day(end),
        documentFileId,
        ...(isVoided
          ? {
              status: 'VOIDED',
              voidReason: 'Wrong coverage dates entered.',
              voidedAt: at(-30),
              voidedById: get(ctx.users, 'fleet.test'),
            }
          : {}),
      },
    });
  }
}

// ---------- drivers and assignments ----------
interface DriverSpec {
  key: string;
  first: string;
  last: string;
  licenseType: LicenseType;
  expiresIn: number;
  isActive?: boolean;
}

const DRIVERS: DriverSpec[] = [
  {
    key: 'assigned',
    first: 'Andres',
    last: 'Villanueva',
    licenseType: 'PROFESSIONAL',
    expiresIn: 900,
  },
  {
    key: 'expiring',
    first: 'Benjie',
    last: 'Ramos',
    licenseType: 'PROFESSIONAL',
    expiresIn: 12,
  },
  {
    key: 'pool',
    first: 'Carlo',
    last: 'Mendoza',
    licenseType: 'PROFESSIONAL',
    expiresIn: 700,
  },
  {
    key: 'expired',
    first: 'Dante',
    last: 'Aquino',
    licenseType: 'NON_PROFESSIONAL',
    expiresIn: -15,
  },
  {
    key: 'history',
    first: 'Elmer',
    last: 'Castillo',
    licenseType: 'PROFESSIONAL',
    expiresIn: 500,
  },
  {
    key: 'hold',
    first: 'Fidel',
    last: 'Navarro',
    licenseType: 'PROFESSIONAL',
    expiresIn: 400,
  },
  {
    key: 'inactive',
    first: 'Gerry',
    last: 'Santos',
    licenseType: 'NON_PROFESSIONAL',
    expiresIn: 300,
    isActive: false,
  },
];

/** [driver, plate, startOffset, endOffset | null]. */
const ASSIGNMENTS: [string, string, number, number | null][] = [
  ['inactive', 'NCA 4182', -300, -121],
  ['assigned', 'NCA 4182', -120, null],
  ['expiring', 'NCB 2917', -90, null],
  ['hold', 'NCH 1375', -60, null],
  ['history', 'NCM 2438', -200, -100],
  ['pool', 'NCM 2438', -99, -40],
  ['history', 'NCC 7351', -90, -30],
];

async function createDrivers(ctx: Ctx): Promise<void> {
  for (const [index, spec] of DRIVERS.entries()) {
    const number = `N01-26-${String(index + 1).padStart(6, '0')}`;
    const driver = await ctx.tx.driver.create({
      data: {
        firstName: spec.first,
        lastName: spec.last,
        birthdate: new Date(
          `198${String(index)}-0${String(index + 1)}-15T00:00:00.000Z`,
        ),
        contactNumber: `+6391700000${String(index + 10)}`,
        partnerId: lookup(ctx, 'PARTNER', index % 2 ? 'JK2L2' : 'MYFI'),
        licenseNumber: number,
        licenseKey: number.replace(/\s+/g, '').toUpperCase(),
        licenseType: spec.licenseType,
        licenseIssuedOn: day(spec.expiresIn - 5 * 365),
        licenseExpiresOn: day(spec.expiresIn),
        licenseFrontFileId: await createFile(
          ctx,
          'LICENSE_IMAGE',
          `license-front-${spec.key}.png`,
          'fleet.test',
        ),
        licenseBackFileId: await createFile(
          ctx,
          'LICENSE_IMAGE',
          `license-back-${spec.key}.png`,
          'fleet.test',
        ),
        isActive: spec.isActive ?? true,
      },
      select: { id: true },
    });
    ctx.drivers.set(spec.key, driver.id);
  }
}

async function createAssignments(ctx: Ctx): Promise<void> {
  const fleet = get(ctx.users, 'fleet.test');
  for (const [driver, plate, start, end] of ASSIGNMENTS) {
    await ctx.tx.assignment.create({
      data: {
        driverId: get(ctx.drivers, driver),
        vehicleId: get(ctx.vehicles, plate),
        startedAt: at(start),
        startedById: fleet,
        ...(end === null
          ? {}
          : {
              endedAt: at(end),
              endedById: fleet,
              endReason: 'Reassigned to another vehicle.',
            }),
      },
    });
  }
}

// ---------- fuel ----------
interface FuelProfile {
  plate: string;
  department: string;
  startingOdometer: number;
  driver: string | null;
}
const FUELED: FuelProfile[] = [
  {
    plate: 'NCA 4182',
    department: 'Network',
    startingOdometer: 48_200,
    driver: 'assigned',
  },
  {
    plate: 'NCB 2917',
    department: 'Technical',
    startingOdometer: 61_750,
    driver: 'expiring',
  },
  {
    plate: 'NCC 7351',
    department: 'Sales',
    startingOdometer: 22_400,
    driver: null,
  },
  {
    plate: 'NCM 2438',
    department: 'Network',
    startingOdometer: 35_100,
    driver: null,
  },
  {
    plate: 'NAA 5816',
    department: 'Sales',
    startingOdometer: 15_300,
    driver: null,
  },
  {
    plate: 'NAA 9264',
    department: 'Technical',
    startingOdometer: 9_850,
    driver: null,
  },
];
const SITE_AREAS = [
  'Calapan',
  'Naujan',
  'Pinamalayan',
  'Roxas',
  'Puerto Galera',
];
const FILL_DAY_OFFSETS = [-89, -78, -67, -55, -44, -33, -21, -10, -2];
const FILL_LITERS = [34.8, 38.2, 41.5, 36.4, 39.7, 33.2, 42.1, 37.6, 40.3];
const KM_PER_LITER = [11.8, 12.5, 11.2, 13.1, 10.9, 12.2, 11.5, 12.8, 11.7];
const PRICE_PER_LITER = [
  '59.90',
  '60.40',
  '61.25',
  '62.10',
  '61.80',
  '63.15',
  '62.45',
  '61.95',
  '63.40',
];
const FUEL_STATIONS = ['Petron', 'Shell', 'Caltex', 'Seaoil'];

function fuelAmounts(
  liters: Prisma.Decimal,
  pricePerLiter: Prisma.Decimal,
): {
  actualAmount: Prisma.Decimal;
  poAmount: Prisma.Decimal;
} {
  const actualAmount = liters.mul(pricePerLiter).toDecimalPlaces(2);
  return { actualAmount, poAmount: actualAmount.div(100).ceil().mul(100) };
}

async function createFuelEntries(ctx: Ctx): Promise<void> {
  let sequence = 1;
  for (const [vehicleIndex, profile] of FUELED.entries()) {
    let odometer = profile.startingOdometer;
    for (const [fill, offset] of FILL_DAY_OFFSETS.entries()) {
      const liters = new Prisma.Decimal(
        FILL_LITERS[(fill + vehicleIndex * 2) % FILL_LITERS.length] ?? 38,
      );
      const efficiency =
        KM_PER_LITER[(fill + vehicleIndex * 3) % KM_PER_LITER.length] ?? 11.5;
      odometer += Math.round(liters.toNumber() * efficiency);
      const purchaseDate = day(offset);
      const stationIndex = (fill + vehicleIndex) % FUEL_STATIONS.length;
      const station = FUEL_STATIONS[stationIndex] ?? 'Petron';
      const basePrice =
        PRICE_PER_LITER[(fill * 2 + vehicleIndex) % PRICE_PER_LITER.length] ??
        '62.00';
      const unitPrice = new Prisma.Decimal(basePrice).add(stationIndex * 0.2);
      const orderYear = String(purchaseDate.getUTCFullYear()).slice(-2);
      await ctx.tx.fuelEntry.create({
        data: {
          purchaseDate,
          consumerType: 'VEHICLE',
          vehicleId: get(ctx.vehicles, profile.plate),
          odometer: new Prisma.Decimal(odometer),
          poNumber: `PO-${orderYear}-${String(sequence).padStart(4, '0')}`,
          ...fuelAmounts(liters, unitPrice),
          liters,
          // NCC 7351's latest fill has no invoice for the missing-invoice flow.
          salesInvoice:
            profile.plate === 'NCC 7351' && fill === FILL_DAY_OFFSETS.length - 1
              ? null
              : `SI-${String(sequence).padStart(5, '0')}`,
          fuelStationId: lookup(ctx, 'FUEL_STATION', station),
          departmentId: lookup(ctx, 'DEPARTMENT', profile.department),
          siteAreaId: lookup(
            ctx,
            'SITE_AREA',
            SITE_AREAS[(fill + vehicleIndex) % SITE_AREAS.length] ?? 'Calapan',
          ),
          driverId: profile.driver ? get(ctx.drivers, profile.driver) : null,
        },
      });
      sequence++;
    }
    ctx.vehicleOdometers.set(profile.plate, odometer);
  }
  for (const [index, offset] of [-75, -44, -15].entries()) {
    const liters = new Prisma.Decimal([72, 65, 78][index] ?? 70);
    const unitPrice = new Prisma.Decimal(
      ['60.20', '61.35', '62.80'][index] ?? '61.00',
    );
    const purchaseDate = day(offset);
    await ctx.tx.fuelEntry.create({
      data: {
        purchaseDate,
        consumerType: 'CONTAINER',
        containerId: lookup(ctx, 'CONTAINER', 'Generator tank - Calapan'),
        poNumber: `PO-${String(purchaseDate.getUTCFullYear()).slice(-2)}-${String(sequence++).padStart(4, '0')}`,
        ...fuelAmounts(liters, unitPrice),
        liters,
        fuelStationId: lookup(ctx, 'FUEL_STATION', 'Petron'),
        departmentId: lookup(ctx, 'DEPARTMENT', 'Network'),
        siteAreaId: lookup(ctx, 'SITE_AREA', 'Calapan'),
        note: 'Generator refill for the Calapan site.',
      },
    });
  }
}

// ---------- dashboard checklist examples ----------
async function createDashboardChecklists(ctx: Ctx): Promise<void> {
  const odometerAtLastFill = ctx.vehicleOdometers.get('NCA 4182');
  if (odometerAtLastFill === undefined)
    throw new Error('Dev seed: missing fuel odometer for NCA 4182.');
  const odometerPhotoId = await createFile(
    ctx,
    'ODOMETER_PHOTO',
    'checklist-odometer-in.png',
    'driver.assigned.test',
  );
  await ctx.tx.checklist.create({
    data: {
      vehicleId: get(ctx.vehicles, 'NCA 4182'),
      driverId: get(ctx.drivers, 'assigned'),
      startedAt: at(-1),
      originSiteId: lookup(ctx, 'SITE_AREA', 'Calapan'),
      destinationSiteId: lookup(ctx, 'SITE_AREA', 'Naujan'),
      odometerIn: odometerAtLastFill + 120,
      odometerInPhotoId: odometerPhotoId,
      brakes: 'BAD',
      lights: 'GOOD',
      oil: 'GOOD',
      water: 'GOOD',
      battery: 'GOOD',
      air: 'GOOD',
      gas: 'GOOD',
      engine: 'GOOD',
      tires: 'GOOD',
      tools: 'GOOD',
      self: 'GOOD',
      hasIssues: true,
      remarks: 'Brake pedal feels soft; please inspect before next trip.',
      comments: 'Seeded example for the dashboard checklist cards.',
      createdById: get(ctx.users, 'driver.assigned.test'),
    },
  });
}

// ---------- vendors, mechanics, parts ----------
async function createVendorsAndMechanics(ctx: Ctx): Promise<void> {
  const vendors: [string, string, boolean][] = [
    ['Calapan Auto Supply', 'Calapan City', true],
    ['Mindoro Parts Center', 'Pinamalayan', true],
    ['Roxas Tire and Battery', 'Roxas', true],
    ['Old Supplier Trading', 'Naujan', false],
  ];
  for (const [index, [name, address, isActive]] of vendors.entries()) {
    const vendor = await ctx.tx.vendor.create({
      data: {
        name,
        nameKey: name.toLowerCase(),
        address,
        isActive,
        contactNumber: `+6391700001${String(index + 10)}`,
      },
      select: { id: true },
    });
    ctx.vendors.set(name, vendor.id);
  }
  const mechanics: [string, string, boolean][] = [
    ['Ramon', 'Bautista', true],
    ['Lito', 'Garcia', true],
    ['Noel', 'Fernandez', true],
    ['Arnel', 'Reyes', false],
  ];
  for (const [firstName, lastName, isActive] of mechanics) {
    const mechanic = await ctx.tx.mechanic.create({
      data: { firstName, lastName, isActive },
      select: { id: true },
    });
    ctx.mechanics.set(firstName, mechanic.id);
  }
}

interface PartSpec {
  key: string;
  name: string;
  unit: PartUnit;
  source: PartSource;
  condition: PartCondition;
  minimumStock: number;
  vendor?: string;
}

const PARTS: PartSpec[] = [
  {
    key: 'oilFilter',
    name: 'Oil filter',
    unit: 'PIECES',
    source: 'PURCHASED',
    condition: 'NEW',
    minimumStock: 5,
    vendor: 'Calapan Auto Supply',
  },
  {
    key: 'engineOil',
    name: 'Engine oil 10W-30',
    unit: 'LITER',
    source: 'PURCHASED',
    condition: 'NEW',
    minimumStock: 10,
    vendor: 'Calapan Auto Supply',
  },
  {
    key: 'brakePads',
    name: 'Brake pad set',
    unit: 'SET',
    source: 'PURCHASED',
    condition: 'NEW',
    minimumStock: 3,
    vendor: 'Mindoro Parts Center',
  },
  {
    key: 'wiper',
    name: 'Wiper blade 18in',
    unit: 'PIECES',
    source: 'PURCHASED',
    condition: 'NEW',
    minimumStock: 4,
    vendor: 'Mindoro Parts Center',
  },
  {
    key: 'battery',
    name: 'Battery 12V NS60',
    unit: 'PIECES',
    source: 'IN_HOUSE',
    condition: 'REFURBISHED',
    minimumStock: 1,
  },
  {
    key: 'sparkPlug',
    name: 'Spark plug',
    unit: 'PIECES',
    source: 'PURCHASED',
    condition: 'NEW',
    minimumStock: 8,
    vendor: 'Mindoro Parts Center',
  },
];

async function createParts(ctx: Ctx): Promise<void> {
  for (const spec of PARTS) {
    const part = await ctx.tx.sparePart.create({
      data: {
        name: spec.name,
        unit: spec.unit,
        source: spec.source,
        condition: spec.condition,
        minimumStock: spec.minimumStock,
        defaultVendorId: spec.vendor ? get(ctx.vendors, spec.vendor) : null,
      },
      select: { id: true },
    });
    ctx.parts.set(spec.key, part.id);
  }
}

interface MovementSpec {
  part: string;
  type: StockMovementType;
  quantity: number;
  offset: number;
  unitPrice?: string;
  vendor?: string;
  plate?: string;
  jobOrder?: string;
  reference?: string;
  reason?: string;
}

/** In date order, so each stockAfter follows the one before it. */
const MOVEMENTS: MovementSpec[] = [
  {
    part: 'oilFilter',
    type: 'RECEIVED',
    quantity: 20,
    offset: -80,
    unitPrice: '350.00',
    vendor: 'Calapan Auto Supply',
    reference: 'DR-1001',
  },
  {
    part: 'engineOil',
    type: 'RECEIVED',
    quantity: 40,
    offset: -80,
    unitPrice: '280.00',
    vendor: 'Calapan Auto Supply',
    reference: 'DR-1001',
  },
  {
    part: 'battery',
    type: 'ADJUSTED',
    quantity: 2,
    offset: -75,
    reason: 'Opening count of refurbished batteries.',
  },
  {
    part: 'brakePads',
    type: 'RECEIVED',
    quantity: 4,
    offset: -70,
    unitPrice: '1850.00',
    vendor: 'Mindoro Parts Center',
    reference: 'DR-2001',
  },
  {
    part: 'wiper',
    type: 'RECEIVED',
    quantity: 10,
    offset: -60,
    unitPrice: '250.00',
    vendor: 'Mindoro Parts Center',
    reference: 'DR-2002',
  },
  {
    part: 'brakePads',
    type: 'ISSUED',
    quantity: -3,
    offset: -50,
    plate: 'NCM 2438',
    reference: 'Front and rear brakes',
  },
  {
    part: 'brakePads',
    type: 'RETURNED',
    quantity: 1,
    offset: -49,
    plate: 'NCM 2438',
    reason: 'One set was not needed.',
  },
  {
    part: 'oilFilter',
    type: 'ISSUED',
    quantity: -2,
    // Linked parts leave stock when a job order completes (T-3.6), on day 4 of its events.
    offset: -26,
    plate: 'NCJ 5924',
    jobOrder: 'completed',
  },
  {
    part: 'engineOil',
    type: 'ADJUSTED',
    quantity: -1,
    offset: -1,
    reason: 'Spilled during transfer.',
  },
];

async function createMovements(ctx: Ctx): Promise<void> {
  const stock = new Map<string, Prisma.Decimal>();
  const lastPrice = new Map<string, string>();
  for (const [index, spec] of MOVEMENTS.entries()) {
    const after = (stock.get(spec.part) ?? new Prisma.Decimal(0)).add(
      spec.quantity,
    );
    stock.set(spec.part, after);
    if (spec.unitPrice) lastPrice.set(spec.part, spec.unitPrice);
    await ctx.tx.stockMovement.create({
      data: {
        sparePartId: get(ctx.parts, spec.part),
        type: spec.type,
        quantityChange: spec.quantity,
        stockAfter: after,
        movementDate: day(spec.offset),
        unitPrice: spec.unitPrice ?? null,
        vendorId: spec.vendor ? get(ctx.vendors, spec.vendor) : null,
        vehicleId: spec.plate ? get(ctx.vehicles, spec.plate) : null,
        jobOrderId: spec.jobOrder ? get(ctx.jobOrders, spec.jobOrder) : null,
        reference: spec.reference ?? null,
        reason: spec.reason ?? null,
        createdById: get(ctx.users, 'maint.test'),
        createdAt: at(spec.offset, index % 8),
      },
    });
  }
  for (const [part, currentStock] of stock)
    await ctx.tx.sparePart.update({
      where: { id: get(ctx.parts, part) },
      data: { currentStock, lastUnitPrice: lastPrice.get(part) ?? null },
    });
}

// ---------- job orders ----------
interface MaterialSpec {
  description: string;
  quantity: number;
  unit: string;
  unitPrice: string;
  part?: string;
}

interface JobOrderSpec {
  key: string;
  plate: string;
  serviceType: ServiceType;
  status: JobOrderStatus;
  requested: number;
  complaint: string;
  createdBy: string;
  driver?: string;
  mechanic?: string;
  diagnosis?: string;
  workDescription?: string;
  otherCost?: string;
  materials?: MaterialSpec[];
  returnNote?: string;
  holdReason?: string;
  cancelReason?: string;
  hasReceipt?: boolean;
}

const OIL = {
  description: 'Engine oil 10W-30',
  quantity: 4,
  unit: 'L',
  unitPrice: '280.00',
  part: 'engineOil',
};
const FILTER = {
  description: 'Oil filter',
  quantity: 1,
  unit: 'pcs',
  unitPrice: '350.00',
  part: 'oilFilter',
};

const JOB_ORDERS: JobOrderSpec[] = [
  {
    key: 'history',
    plate: 'NCA 4182',
    serviceType: 'MAINTENANCE',
    status: 'COMPLETED',
    requested: -60,
    complaint: 'Scheduled tune-up.',
    createdBy: 'maint.test',
    driver: 'assigned',
    mechanic: 'Lito',
    workDescription: 'Tune-up done, plugs cleaned.',
    otherCost: '1200.00',
  },
  {
    key: 'completed',
    plate: 'NCJ 5924',
    serviceType: 'MAINTENANCE',
    status: 'COMPLETED',
    requested: -30,
    complaint: 'Change oil and filter.',
    createdBy: 'maint.test',
    mechanic: 'Ramon',
    workDescription: 'Changed oil and both oil filters.',
    otherCost: '500.00',
    materials: [
      { ...FILTER, quantity: 2 },
      {
        description: 'Shop rags',
        quantity: 1,
        unit: 'pack',
        unitPrice: '150.00',
      },
    ],
    hasReceipt: true,
  },
  {
    key: 'cancelled',
    plate: 'NCM 2438',
    serviceType: 'REPAIR',
    status: 'CANCELLED',
    requested: -20,
    complaint: 'Broken right side mirror.',
    createdBy: 'maint.test',
    cancelReason: 'Duplicate of an earlier request.',
  },
  {
    key: 'onHold',
    plate: 'NCH 1375',
    serviceType: 'REPAIR',
    status: 'ON_HOLD',
    requested: -10,
    complaint: 'Transmission slipping in 2nd gear.',
    createdBy: 'maint.test',
    driver: 'hold',
    mechanic: 'Noel',
    diagnosis: 'Worn clutch disc.',
    holdReason: 'Waiting for the clutch kit from the supplier.',
    materials: [
      {
        description: 'Clutch kit',
        quantity: 1,
        unit: 'set',
        unitPrice: '6500.00',
      },
    ],
  },
  {
    key: 'returned',
    plate: 'NCC 7351',
    serviceType: 'REPAIR',
    status: 'DRAFT',
    requested: -6,
    complaint: 'Aircon not cooling.',
    createdBy: 'maint.test',
    returnNote: 'Add the shop quotation and the odometer reading.',
  },
  {
    key: 'approved',
    plate: 'NCD 6048',
    serviceType: 'MAINTENANCE',
    status: 'APPROVED',
    requested: -5,
    complaint: 'Replace front brake pads.',
    createdBy: 'maint.test',
    mechanic: 'Ramon',
    materials: [
      {
        description: 'Brake pad set',
        quantity: 1,
        unit: 'set',
        unitPrice: '1850.00',
        part: 'brakePads',
      },
    ],
    otherCost: '400.00',
  },
  {
    key: 'inProgress',
    plate: 'NCB 2917',
    serviceType: 'REPAIR',
    status: 'IN_PROGRESS',
    requested: -4,
    complaint: 'Engine overheating.',
    createdBy: 'maint.test',
    driver: 'expiring',
    mechanic: 'Lito',
    diagnosis: 'Leaking radiator hose.',
    materials: [
      OIL,
      {
        description: 'Radiator hose',
        quantity: 1,
        unit: 'pcs',
        unitPrice: '650.00',
      },
    ],
  },
  {
    key: 'forApproval',
    plate: 'NCF 8543',
    serviceType: 'MAINTENANCE',
    status: 'FOR_APPROVAL',
    requested: -2,
    complaint: 'Preventive maintenance at 50,000 km.',
    createdBy: 'maint.test',
    materials: [
      {
        description: 'Wiper blade 18in',
        quantity: 2,
        unit: 'pcs',
        unitPrice: '250.00',
        part: 'wiper',
      },
    ],
    otherCost: '600.00',
  },
  {
    key: 'ownSubmission',
    plate: 'NCG 3902',
    serviceType: 'REPAIR',
    status: 'FOR_APPROVAL',
    requested: -2,
    complaint: 'Rear left tire worn out.',
    createdBy: 'maint.approver.test',
    materials: [
      {
        description: 'Tire 195R15',
        quantity: 1,
        unit: 'pcs',
        unitPrice: '4200.00',
      },
    ],
  },
  {
    key: 'draft',
    plate: 'NCE 2196',
    serviceType: 'MAINTENANCE',
    status: 'DRAFT',
    requested: -1,
    complaint: 'Change oil and filter due.',
    createdBy: 'maint.test',
    materials: [OIL, FILTER],
  },
];

type Step = [JobOrderAction, JobOrderStatus];
const SUBMITTED: Step[] = [
  ['CREATE', 'DRAFT'],
  ['SUBMIT', 'FOR_APPROVAL'],
];
const STARTED: Step[] = [
  ...SUBMITTED,
  ['APPROVE', 'APPROVED'],
  ['START', 'IN_PROGRESS'],
];
const PATHS: Record<JobOrderStatus, Step[]> = {
  DRAFT: [['CREATE', 'DRAFT']],
  FOR_APPROVAL: SUBMITTED,
  APPROVED: [...SUBMITTED, ['APPROVE', 'APPROVED']],
  IN_PROGRESS: STARTED,
  ON_HOLD: [...STARTED, ['HOLD', 'ON_HOLD']],
  COMPLETED: [...STARTED, ['COMPLETE', 'COMPLETED']],
  CANCELLED: [...SUBMITTED, ['CANCEL', 'CANCELLED']],
};
const RETURNED: Step[] = [...SUBMITTED, ['RETURN', 'DRAFT']];

function approverFor(creator: string): string {
  return creator === 'maint.approver.test'
    ? 'fleet.approver.test'
    : 'maint.approver.test';
}

/** One event per day from the request date, so dates and events agree. */
function plannedEvents(spec: JobOrderSpec): {
  action: JobOrderAction;
  from: JobOrderStatus | null;
  to: JobOrderStatus;
  offset: number;
  actor: string;
}[] {
  const steps = spec.returnNote ? RETURNED : PATHS[spec.status];
  return steps.map(([action, to], index) => ({
    action,
    from: index === 0 ? null : (steps[index - 1]?.[1] ?? null),
    to,
    offset: spec.requested + index,
    actor:
      action === 'APPROVE' || action === 'RETURN'
        ? approverFor(spec.createdBy)
        : spec.createdBy,
  }));
}

function orderLines(
  ctx: Ctx,
  spec: JobOrderSpec,
): {
  lines: Prisma.JobOrderMaterialUncheckedCreateWithoutJobOrderInput[];
  materialsCost: Prisma.Decimal;
} {
  const lines = (spec.materials ?? []).map((material, index) => ({
    lineNo: index + 1,
    description: material.description,
    quantity: material.quantity,
    unit: material.unit,
    unitPrice: material.unitPrice,
    lineTotal: new Prisma.Decimal(material.unitPrice).mul(material.quantity),
    sparePartId: material.part ? get(ctx.parts, material.part) : null,
  }));
  const materialsCost = lines.reduce(
    (sum, line) => sum.add(line.lineTotal),
    new Prisma.Decimal(0),
  );
  return { lines, materialsCost };
}

async function createJobOrders(ctx: Ctx): Promise<void> {
  const counters = new Map<number, number>();
  for (const spec of JOB_ORDERS) {
    const requested = day(spec.requested);
    const year = requested.getUTCFullYear();
    const sequence = (counters.get(year) ?? 0) + 1;
    counters.set(year, sequence);
    const events = plannedEvents(spec);
    const when = (action: JobOrderAction) =>
      events.find((event) => event.action === action);
    const submit = spec.returnNote ? undefined : when('SUBMIT');
    const approve = when('APPROVE');
    const start = when('START');
    const complete = when('COMPLETE');
    const { lines, materialsCost } = orderLines(ctx, spec);
    const otherCost = new Prisma.Decimal(spec.otherCost ?? 0);
    const order = await ctx.tx.jobOrder.create({
      data: {
        number: `JO-${String(year)}-${String(sequence).padStart(4, '0')}`,
        numberYear: year,
        numberSeq: sequence,
        serviceType: spec.serviceType,
        status: spec.status,
        vehicleId: get(ctx.vehicles, spec.plate),
        driverId: spec.driver ? get(ctx.drivers, spec.driver) : null,
        mechanicId: spec.mechanic ? get(ctx.mechanics, spec.mechanic) : null,
        dateRequested: requested,
        dateStarted: start ? day(start.offset) : null,
        dateCompleted: complete ? day(complete.offset) : null,
        complaint: spec.complaint,
        diagnosis: spec.diagnosis ?? null,
        workDescription: spec.workDescription ?? null,
        materialsCost,
        otherCost,
        totalCost: materialsCost.add(otherCost),
        returnNote: spec.returnNote ?? null,
        holdReason: spec.holdReason ?? null,
        cancelReason: spec.cancelReason ?? null,
        submittedById: submit ? get(ctx.users, submit.actor) : null,
        submittedAt: submit ? at(submit.offset) : null,
        approvedById: approve ? get(ctx.users, approve.actor) : null,
        approvedAt: approve ? at(approve.offset) : null,
        completedById: complete ? get(ctx.users, complete.actor) : null,
        completedAt: complete ? at(complete.offset) : null,
        createdById: get(ctx.users, spec.createdBy),
        createdAt: at(spec.requested),
        materials: { create: lines },
        events: {
          create: events.map((event) => ({
            action: event.action,
            fromStatus: event.from,
            toStatus: event.to,
            note:
              event.action === 'RETURN'
                ? (spec.returnNote ?? null)
                : event.action === 'HOLD'
                  ? (spec.holdReason ?? null)
                  : null,
            actorId: get(ctx.users, event.actor),
            createdAt: at(event.offset),
          })),
        },
      },
      select: { id: true },
    });
    ctx.jobOrders.set(spec.key, order.id);
    if (spec.hasReceipt) {
      const fileId = await createFile(
        ctx,
        'JOB_ORDER_RECEIPT',
        `receipt-${spec.key}.pdf`,
        'maint.test',
      );
      await ctx.tx.jobOrderReceipt.create({
        data: {
          jobOrderId: order.id,
          fileId,
          uploadedById: get(ctx.users, 'maint.test'),
        },
      });
    }
  }
  for (const [year, lastValue] of counters)
    await ctx.tx.documentCounter.create({
      data: { type: 'JOB_ORDER', year, lastValue },
    });
}

// ---------- derived vehicle status ----------
/** Mirrors VehiclesService.recalculateStatus (BR-07) for seeded rows. */
async function recalculateStatuses(ctx: Ctx): Promise<void> {
  for (const vehicleId of ctx.vehicles.values()) {
    const currentDrivers = await ctx.tx.assignment.count({
      where: { vehicleId, endedAt: null },
    });
    const openOrders = await ctx.tx.jobOrder.findMany({
      where: { vehicleId, status: { in: [...workStatuses] } },
      select: { serviceType: true },
    });
    await ctx.tx.vehicle.update({
      where: { id: vehicleId },
      data: {
        derivedStatus: deriveStatus({
          hasCurrentDriver: currentDrivers > 0,
          openJobOrderTypes: openOrders.map(({ serviceType }) => serviceType),
        }),
      },
    });
  }
}

// ---------- run ----------
async function hashTestPassword(): Promise<string> {
  for (const { username } of ACCOUNTS) {
    if (
      !getNewPasswordSchema(username).safeParse(env.SEED_TEST_PASSWORD).success
    )
      throw new Error(
        `SEED_TEST_PASSWORD must follow BR-02 (it fails for ${username}).`,
      );
  }
  return hash(env.SEED_TEST_PASSWORD, { type: argon2id });
}

async function writeFiles(files: Ctx['files']): Promise<void> {
  const root = resolve(env.UPLOADS_DIR);
  for (const { storageKey, data } of files) {
    const path = resolve(root, storageKey);
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    await writeFile(path, data, { mode: 0o600 });
  }
}

const passwordHash = await hashTestPassword();
const prisma = createPrismaClient(env.DATABASE_URL);
try {
  const files = await prisma.$transaction(
    async (tx) => {
      if (
        await tx.user.findUnique({
          where: { username: 'admin.test' },
          select: { id: true },
        })
      )
        throw new Error(
          'Dev seed data already exists. Run `pnpm exec prisma migrate reset` first.',
        );
      const ctx: Ctx = {
        tx,
        users: new Map(),
        lookups: new Map(),
        vehicles: new Map(),
        drivers: new Map(),
        parts: new Map(),
        vendors: new Map(),
        mechanics: new Map(),
        jobOrders: new Map(),
        vehicleOdometers: new Map(),
        files: [],
      };
      if (
        !(await tx.lookupValue.findFirst({
          where: { type: 'DEPARTMENT' },
          select: { id: true },
        }))
      )
        throw new Error(
          'Reference data is missing. Run `pnpm run db:seed` first.',
        );
      await loadLookups(ctx);
      await createAccounts(
        ctx,
        ACCOUNTS.filter((account) => !account.driver),
        passwordHash,
      );
      await createVehicles(ctx);
      await createDrivers(ctx);
      await createAccounts(
        ctx,
        ACCOUNTS.filter((account) => account.driver),
        passwordHash,
      );
      await createAssignments(ctx);
      await createFuelEntries(ctx);
      await createDashboardChecklists(ctx);
      await createVendorsAndMechanics(ctx);
      await createParts(ctx);
      await createJobOrders(ctx);
      await createMovements(ctx);
      await recalculateStatuses(ctx);
      return ctx.files;
    },
    { timeout: 120_000 },
  );
  await writeFiles(files);
  console.log(
    `Dev seed done: ${String(ACCOUNTS.length)} accounts, ${String(VEHICLES.length)} vehicles, ${String(JOB_ORDERS.length)} job orders, ${String(files.length)} files.`,
  );
} finally {
  await prisma.$disconnect();
}
