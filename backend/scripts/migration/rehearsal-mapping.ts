import { createHash } from 'node:crypto';
import { z } from 'zod';
import { fromDay } from '#src/compliance/compliance-view.js';
import {
  exceedsCharacterLimit,
  LOOKUP_KEY_LIMIT,
} from '#src/common/normalized-key.js';
import { toE164Mobile, toLicenseKey } from '#src/drivers/driver-rules.js';
import { toPlateKey, deriveStatus } from '#src/vehicles/vehicle-status.js';
import type {
  Prisma,
  JobOrderStatus,
  FileCategory,
} from '#src/generated/prisma/client.js';
import type { auditFiles } from './audit-files.js';
import { InspectionError } from './config.js';
import type { AuditRows } from './extract-audit.js';
import type { LegacyReader } from './legacy.js';
import type { applyReviewedInputs } from './reviewed-inputs.js';
import { workStatuses } from '#src/job-orders/job-order-transitions.js';

const unique = (ids: (string | null)[]) => [
  ...new Set(ids.filter((id): id is string => id !== null)),
];

export async function extractRehearsalDetails(
  read: LegacyReader,
  rows: AuditRows,
) {
  function scoped<T>(ids: string[], sql: string): Promise<T[]> {
    return ids.length ? read<T>(sql, [ids]) : Promise.resolve([]);
  }
  const companies = await scoped<{ id: string; name: string }>(
    unique(rows.companyDetails.map((row) => row.companyId)),
    'SELECT CAST(id AS CHAR) AS id, name FROM vehicle_companies WHERE id IN (?) ORDER BY vehicle_companies.id',
  );
  const mechanics = await scoped<{
    id: string;
    firstName: string;
    middleName: string | null;
    lastName: string;
    contact: string;
    address: string | null;
    createdAt: string;
    updatedAt: string | null;
  }>(
    unique(rows.orders.map((row) => row.mechanicId)),
    `
    SELECT CAST(id AS CHAR) AS id, first_name AS firstName, middle_name AS middleName,
      last_name AS lastName, contact_number AS contact, address, created_at AS createdAt,
      updated_at AS updatedAt FROM mechanics WHERE id IN (?) ORDER BY mechanics.id`,
  );
  const actors = await scoped<{
    id: string;
    firstName: string;
    middleName: string | null;
    lastName: string;
  }>(
    unique([
      ...rows.orders.flatMap((row) => [row.approvedBy, row.completedBy]),
      ...rows.compliance.map((row) => row.userId),
      ...rows.receipts.map((row) => row.uploadedBy),
    ]),
    `
    SELECT CAST(id AS CHAR) AS id, first_name AS firstName, middle_name AS middleName,
      last_name AS lastName FROM users WHERE id IN (?) ORDER BY users.id`,
  );
  const orders = await scoped<{
    id: string;
    diagnosis: string | null;
    workDescription: string | null;
    remarks: string | null;
    withBudget: number;
    approvalSignatory: string | null;
  }>(
    rows.orders.map((row) => row.id),
    `
    SELECT CAST(id AS CHAR) AS id, diagnosis, work_description AS workDescription, remarks,
      with_budget AS withBudget, approval_signatory AS approvalSignatory
    FROM job_orders WHERE id IN (?) ORDER BY job_orders.id`,
  );
  const columnTypes = await read<{
    tableName: string;
    columnName: string;
    kind: string;
  }>(`
    SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName, DATA_TYPE AS kind
    FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND DATA_TYPE IN ('timestamp', 'datetime')
    ORDER BY TABLE_NAME, COLUMN_NAME`);
  return { companies, mechanics, actors, orders, columnTypes };
}

export function destinationId(key: string): string {
  const hex = createHash('sha256')
    .update(`vms-legacy-mariadb:${key}`)
    .digest('hex');
  const variant = ((parseInt(hex[16], 16) & 3) | 8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function resolveBusinessId(
  table: string,
  legacyId: string,
  matchedIds: ReadonlyMap<string, string> = new Map(),
): string {
  const key = `${table}:${legacyId}`;
  return matchedIds.get(key) ?? destinationId(key);
}

export function historicalTimestamp(value: string, zone: string): Date {
  const match =
    /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?$/.exec(
      value,
    );
  if (
    !match ||
    !z.iso.date().safeParse(value.slice(0, 10)).success ||
    value.startsWith('0000')
  )
    throw new InspectionError('A historical timestamp is invalid.', 1);
  if (zone !== 'UTC' && zone !== 'Asia/Manila')
    throw new InspectionError(
      'This rehearsal supports UTC and Asia/Manila timestamps.',
      2,
    );
  const [, year, , , hour, minute, second] = match;
  // The supported snapshot uses modern Manila dates, after its historical UTC offset changes.
  if (
    +hour > 23 ||
    +minute > 59 ||
    +second > 59 ||
    (zone === 'Asia/Manila' && +year < 1991)
  )
    throw new InspectionError(
      'A historical timestamp is invalid or outside the supported Manila range.',
      1,
    );
  return new Date(value.replace(' ', 'T') + (zone === 'UTC' ? 'Z' : '+08:00'));
}

export function sourceTimestamp(
  table: string,
  column: string,
  value: string,
  columnTypes: ReadonlyMap<string, string>,
  timezone: string,
): Date {
  const kind = required(
    columnTypes.get(`${table}.${column}`),
    `${table}.${column}`,
  );
  return historicalTimestamp(value, kind === 'timestamp' ? 'UTC' : timezone);
}

export function sourceTimestamps(
  table: string,
  row: { createdAt: string | null; updatedAt: string | null },
  columnTypes: ReadonlyMap<string, string>,
  timezone: string,
) {
  const createdAt = sourceTimestamp(
    table,
    'created_at',
    required(row.createdAt, `${table}.created_at`),
    columnTypes,
    timezone,
  );
  return {
    createdAt,
    updatedAt: row.updatedAt
      ? sourceTimestamp(
          table,
          'updated_at',
          row.updatedAt,
          columnTypes,
          timezone,
        )
      : createdAt,
  };
}

function required<T>(value: T | null | undefined, key: string): T {
  if (value == null || value === '')
    throw new InspectionError(`Missing load value for ${key}.`, 1);
  return value;
}

const optional = (value: string | null) => value?.trim() || null;
export function rehearsalLookupName(label: string | null, sourceField: string) {
  const name = optional(label);
  if (!name) return null;
  const nameKey = name.toLowerCase();
  if (
    name.includes('\0') ||
    exceedsCharacterLimit(name, LOOKUP_KEY_LIMIT) ||
    exceedsCharacterLimit(nameKey, LOOKUP_KEY_LIMIT)
  ) {
    throw new InspectionError(
      `Correct ${sourceField}: lookup names and normalized keys must fit ${String(LOOKUP_KEY_LIMIT)} characters and cannot contain a null character.`,
      4,
    );
  }
  return { name, nameKey };
}
const optionalNumber = (value: string | null) =>
  /^(?:n\/?a|none|-)$/i.test(value?.trim() ?? '') ? null : optional(value);
const ref = (table: string, id: string | null) =>
  id === null ? null : destinationId(`${table}:${id}`);
const importerId = destinationId('rehearsal-importer');
const categories = {
  licenseFront: 'LICENSE_IMAGE',
  licenseBack: 'LICENSE_IMAGE',
  insurance: 'COMPLIANCE_DOCUMENT',
  registration: 'COMPLIANCE_DOCUMENT',
  receipt: 'JOB_ORDER_RECEIPT',
} as const satisfies Record<string, FileCategory>;
type Attachment = Awaited<ReturnType<typeof auditFiles>>['entries'][number];

/** A driver plus the images that become its first license entry on insert. */
export interface LegacyDriverRow extends Prisma.DriverCreateManyInput {
  id: string;
  licenseExpiresOn: Date;
  licenseFrontFileId: string;
  licenseBackFileId: string;
}
type Decisions = ReturnType<
  typeof applyReviewedInputs
>['summary']['secondPassDecisions'];

const acceptedReferences = z.object({
  resolutions: z.array(
    z.object({
      sourceTable: z.string(),
      legacyId: z.string(),
      field: z.string(),
      status: z.string(),
      approvedValue: z.unknown(),
    }),
  ),
});

export function mapRehearsal(input: {
  rows: AuditRows;
  details: Awaited<ReturnType<typeof extractRehearsalDetails>>;
  files: Attachment[];
  decisions: Decisions;
  resolutions: unknown;
  timezone: string;
  disabledPasswordHash: string;
  targetMatches?: { sourceTable: string; legacyId: string; targetId: string }[];
}) {
  const { rows, details, files, decisions, timezone } = input;
  const columnTypes = new Map(
    details.columnTypes.map((row) => [
      `${row.tableName}.${row.columnName}`,
      row.kind,
    ]),
  );
  const timestamp = (table: string, column: string, value: string) =>
    sourceTimestamp(table, column, value, columnTypes, timezone);
  const lookups = new Map<string, Prisma.LookupValueCreateManyInput>();
  function lookup(
    type: Prisma.LookupValueCreateManyInput['type'],
    label: string | null,
    sourceField: string,
  ) {
    const values = rehearsalLookupName(label, sourceField);
    if (!values) return null;
    const { name, nameKey } = values;
    const key = `${type}:${nameKey}`;
    const id = destinationId(`lookup:${key}`);
    if (!lookups.has(key)) lookups.set(key, { id, type, name, nameKey });
    return id;
  }
  const users: Prisma.UserCreateManyInput[] = [
    {
      id: importerId,
      username: 'migration-rehearsal',
      firstName: 'Migration',
      lastName: 'Rehearsal',
      role: 'VIEWER',
      isActive: false,
      passwordHash: input.disabledPasswordHash,
    },
    ...details.actors.map(
      ({
        id,
        firstName,
        middleName,
        lastName,
      }): Prisma.UserCreateManyInput => ({
        id: destinationId(`users:${id}`),
        username: `legacy-history-${id}`,
        firstName,
        middleName,
        lastName,
        role: 'VIEWER',
        isActive: false,
        passwordHash: input.disabledPasswordHash,
      }),
    ),
  ];
  const mechanics: Prisma.MechanicCreateManyInput[] = details.mechanics.map(
    (row) => ({
      id: destinationId(`mechanics:${row.id}`),
      firstName: row.firstName,
      middleName: row.middleName,
      lastName: row.lastName,
      contactNumber: row.contact,
      address: row.address,
      ...sourceTimestamps('mechanics', row, columnTypes, timezone),
    }),
  );
  const businessIds = new Map<string, string>();
  const matchedIds = new Map(
    (input.targetMatches ?? []).map((match) => [
      `${match.sourceTable}:${match.legacyId}`,
      match.targetId,
    ]),
  );
  function businessId(table: string, id: string) {
    const key = `${table}:${id}`;
    const target = resolveBusinessId(table, id, matchedIds);
    businessIds.set(key, target);
    return target;
  }
  const fileIds = new Map<string, string>();
  const documents = files.map((entry) => {
    const { sourceTable, legacyId, field } = entry;
    if (!Object.hasOwn(categories, field))
      throw new InspectionError('Unknown attachment category.', 1);
    const category = categories[field];
    const key = `${sourceTable}:${legacyId}:${field}`;
    const id = destinationId(`file:${key}`);
    fileIds.set(key, id);
    const period = rows.compliance.find(
      (row) => row.table === sourceTable && row.id === legacyId,
    );
    const receipt = rows.receipts.find(
      (row) => sourceTable === 'jo_receipt' && row.id === legacyId,
    );
    const driver = rows.drivers.find(
      (row) => sourceTable === 'drivers' && row.id === legacyId,
    );
    const sourcePath = required(entry.sourcePath, key);
    const createdAt = timestamp(
      sourceTable,
      'created_at',
      required((period ?? receipt ?? driver)?.createdAt, key),
    );
    const data: Prisma.FileCreateManyInput = {
      id,
      category,
      storageKey: `${category}/${id}`,
      originalName:
        receipt?.originalName || sourcePath.split(/[\\/]/).at(-1) || '',
      mimeType: required(entry.mimeType, key),
      sizeBytes: required(entry.sizeBytes, key),
      uploadedById:
        ref('users', period?.userId ?? receipt?.uploadedBy ?? null) ??
        importerId,
      createdAt,
      updatedAt: createdAt,
    };
    return {
      key: `file:${key}`,
      sourcePath,
      checksum: required(entry.sha256, key),
      data,
    };
  });
  const drivers: LegacyDriverRow[] = rows.drivers.map((row) => ({
    id: businessId('drivers', row.id),
    firstName: row.firstName,
    middleName: row.middleName,
    lastName: row.lastName,
    birthdate: fromDay(row.birthdate),
    contactNumber: toE164Mobile(row.contact) ?? row.contact,
    partnerId: lookup('PARTNER', row.partner, `drivers.partner (${row.id})`),
    licenseNumber: row.license,
    licenseKey: toLicenseKey(row.license),
    licenseType:
      row.licenseType === 'Professional' ? 'PROFESSIONAL' : 'NON_PROFESSIONAL',
    licenseIssuedOn: row.issued === null ? null : fromDay(row.issued),
    licenseExpiresOn: fromDay(required(row.expires, `drivers:${row.id}`)),
    licenseFrontFileId: required(
      fileIds.get(`drivers:${row.id}:licenseFront`),
      `driver front:${row.id}`,
    ),
    licenseBackFileId: required(
      fileIds.get(`drivers:${row.id}:licenseBack`),
      `driver back:${row.id}`,
    ),
    isActive: row.status === 'active',
    ...sourceTimestamps('drivers', row, columnTypes, timezone),
  }));
  const statuses = {
    'Completed / Approved': 'COMPLETED',
    'In Progress / Approved': 'IN_PROGRESS',
    'Pending / Approved': 'APPROVED',
  } as const satisfies Record<string, JobOrderStatus>;
  const orders: Prisma.JobOrderCreateManyInput[] = rows.orders.map((row) => {
    const match = required(
      /^JO-(\d{4})-(\d+)$/.exec(row.number),
      `job_orders:${row.id}`,
    );
    const status = decisions
      ?.filter((item) => item.sourceTable === 'job_orders')
      .find((item) => item.legacyId === row.id);
    const pair = `${row.status} / ${row.approvalStatus}`;
    const extra = required(
      details.orders.find((item) => item.id === row.id),
      `order details:${row.id}`,
    );
    return {
      id: businessId('job_orders', row.id),
      number: row.number,
      numberYear: +match[1],
      numberSeq: +match[2],
      serviceType: row.serviceType === 'Repair' ? 'REPAIR' : 'MAINTENANCE',
      status:
        status?.status ??
        required(
          statuses[pair as keyof typeof statuses],
          `job order status:${row.id}`,
        ),
      vehicleId: businessId('vehicles', row.vehicleId),
      driverId:
        row.driverId === null ? null : businessId('drivers', row.driverId),
      mechanicId: ref('mechanics', row.mechanicId),
      dateRequested: fromDay(row.requestedAt.slice(0, 10)),
      dateStarted: row.startedAt ? fromDay(row.startedAt.slice(0, 10)) : null,
      dateCompleted: row.completedAt
        ? fromDay(row.completedAt.slice(0, 10))
        : null,
      odometer: row.odometer,
      complaint: row.complaint?.trim() || 'Not recorded in legacy system',
      diagnosis: extra.diagnosis,
      workDescription: extra.workDescription,
      remarks: extra.remarks,
      materialsCost: row.materialsCost,
      otherCost: row.otherCost,
      totalCost: row.totalCost,
      createdById: importerId,
      approvedById: ref('users', row.approvedBy),
      approvedAt: row.approvedAt
        ? timestamp('job_orders', 'approved_at', row.approvedAt)
        : null,
      completedById: ref('users', row.completedBy),
      ...sourceTimestamps('job_orders', row, columnTypes, timezone),
    };
  });
  const vehicles: Prisma.VehicleCreateManyInput[] = rows.vehicles.map((row) => {
    const detail = required(
      rows.companyDetails.find((item) => item.vehicleId === row.id),
      `company detail:${row.id}`,
    );
    const company = required(
      details.companies.find((item) => item.id === detail.companyId),
      `vehicle company:${row.id}`,
    );
    const review = decisions
      ?.filter((item) => item.sourceTable === 'company_vehicles')
      .find((item) => item.legacyId === detail.id);
    const id = businessId('vehicles', row.id);
    const openJobOrderTypes = orders
      .filter(
        (order) =>
          order.vehicleId === id &&
          workStatuses.some((status) => status === order.status),
      )
      .map((order) => order.serviceType);
    return {
      id,
      ownership: 'COMPANY',
      plateNumber: row.plate,
      plateKey: toPlateKey(row.plate),
      brand: row.brand,
      model: row.model,
      companyId: lookup(
        'VEHICLE_COMPANY',
        company.name,
        `vehicle_companies.name (${company.id})`,
      ),
      categoryId: lookup(
        'VEHICLE_CATEGORY',
        required(detail.category, `category:${row.id}`),
        `company_vehicles.category (${detail.id})`,
      ),
      partnerId: lookup(
        'PARTNER',
        detail.partner,
        `company_vehicles.partner (${detail.id})`,
      ),
      mvNumber: optionalNumber(detail.mvNumber),
      orNumber: optionalNumber(detail.orNumber),
      hasTopLoad: row.topLoad === 1,
      derivedStatus: deriveStatus({
        hasCurrentDriver: false,
        openJobOrderTypes,
      }),
      manualStatus:
        review && review.status !== 'AVAILABLE' ? review.status : null,
      manualStatusReason: review?.reason ?? null,
      manualStatusSetAt: null,
      ...sourceTimestamps('vehicles', row, columnTypes, timezone),
    };
  });
  const references = acceptedReferences.parse(input.resolutions).resolutions;
  const compliance: Prisma.CompliancePeriodCreateManyInput[] =
    rows.compliance.map((row) => {
      if (row.voided)
        throw new InspectionError(
          `Compliance legacy ID ${row.id} needs a verified voiding actor.`,
          1,
        );
      const reference = references.find(
        (item) =>
          item.sourceTable === row.table &&
          item.legacyId === row.id &&
          item.field === 'referenceNumber' &&
          item.status === 'APPROVED',
      );
      return {
        id: businessId(row.table, row.id),
        vehicleId: businessId('vehicles', row.vehicleId),
        type: row.table === 'insurance' ? 'INSURANCE' : 'REGISTRATION',
        status: 'ACTIVE',
        startDate: fromDay(row.start),
        endDate: fromDay(row.end),
        referenceNumber: z
          .string()
          .trim()
          .min(1)
          .max(50)
          .parse(reference?.approvedValue),
        documentFileId: required(
          fileIds.get(`${row.table}:${row.id}:${row.table}`),
          `compliance file:${row.id}`,
        ),
        ...sourceTimestamps(row.table, row, columnTypes, timezone),
      };
    });
  const materials: Prisma.JobOrderMaterialCreateManyInput[] =
    rows.materials.map((row) => ({
      id: businessId('job_order_materials', row.id),
      jobOrderId: businessId('job_orders', row.orderId),
      lineNo: Number(row.line),
      description: row.description,
      quantity: row.quantity,
      unit: row.unit,
      unitPrice: row.unitPrice,
      lineTotal: row.total,
      remarks: row.remarks,
      ...sourceTimestamps('job_order_materials', row, columnTypes, timezone),
    }));
  const receipts: Prisma.JobOrderReceiptCreateManyInput[] = rows.receipts.map(
    (row) => {
      const createdAt = timestamp(
        'jo_receipt',
        'created_at',
        required(row.createdAt, `receipt:${row.id}`),
      );
      return {
        id: businessId('jo_receipt', row.id),
        jobOrderId: businessId('job_orders', row.orderId),
        fileId: required(
          fileIds.get(`jo_receipt:${row.id}:receipt`),
          `receipt file:${row.id}`,
        ),
        uploadedById: required(
          ref('users', row.uploadedBy),
          `receipt uploader:${row.id}`,
        ),
        createdAt,
        updatedAt: createdAt,
      };
    },
  );
  return {
    businessIds,
    users,
    mechanics,
    lookups: [...lookups.values()],
    vehicles,
    drivers,
    compliance,
    orders,
    materials,
    receipts,
    documents,
  };
}
