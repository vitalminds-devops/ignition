import { z } from 'zod';
import {
  exceedsCharacterLimit,
  LICENSE_KEY_LIMIT,
  PLATE_KEY_LIMIT,
} from '#src/common/normalized-key.js';
import { Prisma } from '#src/generated/prisma/client.js';
import { toPlateKey } from '#src/vehicles/vehicle-status.js';
import { toE164Mobile, toLicenseKey } from '#src/drivers/driver-rules.js';
import type { AuditRows } from './extract-audit.js';
import type { Anomaly } from './inventory.js';

export type { AuditRows } from './extract-audit.js';

const daySchema = z.iso.date();
const timestampSchema = z.iso.datetime();
const ExactDecimal = Prisma.Decimal.clone({ precision: 50 });
const MAX_INT = 2_147_483_647;
const PLACEHOLDER = /^(?:n\/?a|none|-)$/i;
const LEGACY_JOB_STATUSES = [
  'Pending',
  'Approved',
  'In Progress',
  'On Hold',
  'Completed',
  'Cancelled',
];

type Flag = (
  code: string,
  message: string,
  field?: string,
  blocking?: boolean,
) => void;

function forRecord(
  anomalies: Anomaly[],
  sourceTable: string,
  legacyId: string,
): Flag {
  return (code, message, field, blocking = true) =>
    anomalies.push({
      code,
      message,
      sourceTable,
      legacyId,
      field,
      blocking,
      severity: blocking ? 'ERROR' : 'WARNING',
      resolutionRequired: blocking,
    });
}

function checkText(
  flag: Flag,
  value: string | null,
  field: string,
  max: number,
  required = true,
): void {
  if (required && !value?.trim())
    flag('REQUIRED_FIELD_MISSING', 'A destination field needs a value.', field);
  if (value?.includes('\0'))
    flag('FIELD_HAS_NUL', 'Remove the embedded null character.', field);
  if (value && exceedsCharacterLimit(value.trim(), max))
    flag(
      'FIELD_TOO_LONG',
      'The value exceeds the target character limit.',
      field,
    );
}

function getDay(
  value: string | null,
  flag: Flag,
  field: string,
  required = true,
): string | null {
  if (value === null && !required) return null;
  const parsed = daySchema.safeParse(value);
  if (parsed.success && !parsed.data.startsWith('0000-')) return parsed.data;
  flag(
    'INVALID_CALENDAR_DATE',
    'Review the missing, zero, or invalid date.',
    field,
  );
  return null;
}

function getTimestampDay(
  value: string | null,
  flag: Flag,
  field: string,
  required = true,
): string | null {
  if (value === null && !required) return null;
  if (
    value &&
    !value.startsWith('0000-') &&
    timestampSchema.safeParse(`${value.replace(' ', 'T')}Z`).success
  )
    return value.slice(0, 10);
  flag(
    'INVALID_TIMESTAMP',
    'Review the missing, zero, or invalid timestamp.',
    field,
  );
  return null;
}

function checkTimestamps(
  flag: Flag,
  row: { createdAt: string | null; updatedAt: string | null },
): void {
  getTimestampDay(row.createdAt, flag, 'createdAt');
  getTimestampDay(row.updatedAt, flag, 'updatedAt');
}

function checkDuplicates(
  entries: { key: string; flag: Flag }[],
  code: string,
  field: string,
): void {
  const counts = new Map<string, number>();
  for (const { key } of entries) counts.set(key, (counts.get(key) ?? 0) + 1);
  for (const { key, flag } of entries) {
    if ((counts.get(key) ?? 0) > 1)
      flag(
        code,
        'Multiple source rows share this destination identity.',
        field,
      );
  }
}

function checkVehicleRows(rows: AuditRows, anomalies: Anomaly[]): void {
  const plateKeys = rows.vehicles.map((row) => {
    const flag = forRecord(anomalies, 'vehicles', row.id);
    checkText(flag, row.plate, 'plateNumber', 20);
    checkText(flag, row.brand, 'brand', 60);
    checkText(flag, row.model, 'model', 60);
    if (![0, 1].includes(row.topLoad))
      flag('UNSUPPORTED_BOOLEAN', 'Review the top-load flag.', 'hasTopLoad');
    checkTimestamps(flag, row);
    const key = toPlateKey(row.plate);
    if (exceedsCharacterLimit(key, PLATE_KEY_LIMIT))
      flag(
        'NORMALIZED_KEY_TOO_LONG',
        'The normalized plate exceeds 20 characters.',
        'plateNumber',
      );
    if (!key || row.plate.trim().length < 2)
      flag(
        'PLATE_KEY_INVALID',
        'The plate does not meet the application plate rules.',
        'plateNumber',
      );
    return { key, flag };
  });
  checkDuplicates(
    plateKeys.filter(({ key }) => Boolean(key)),
    'DUPLICATE_PLATE_KEY',
    'plateNumber',
  );
  const knownCompanies = new Set(rows.companyIds);
  for (const row of rows.companyDetails) {
    const flag = forRecord(anomalies, 'company_vehicles', row.id);
    if (!knownCompanies.has(row.companyId))
      flag(
        'COMPANY_REFERENCE_MISSING',
        'The company lookup is absent from the source.',
        'companyId',
      );
    if (
      !['Available', 'Under Repair', 'For Registration Renewal'].includes(
        row.status,
      )
    ) {
      flag(
        'VEHICLE_STATUS_REVIEW',
        'Review how to preserve the legacy status and any missing manual-status evidence.',
        'status',
      );
    }
    checkText(flag, row.mvNumber, 'mvNumber', 30, false);
    checkText(flag, row.orNumber, 'orNumber', 30, false);
    checkText(flag, row.partner, 'partner', 100, false);
  }
}

function checkDriverRows(
  rows: AuditRows,
  anomalies: Anomaly[],
  asOf: string,
): number {
  let expired = 0;
  const licenseKeys = rows.drivers.map((row) => {
    const flag = forRecord(anomalies, 'drivers', row.id);
    checkText(flag, row.firstName, 'firstName', 100);
    checkText(flag, row.middleName, 'middleName', 100, false);
    checkText(flag, row.lastName, 'lastName', 100);
    checkText(flag, row.license, 'licenseNumber', 30);
    checkText(flag, row.partner, 'partner', 100, false);
    if (!toE164Mobile(row.contact))
      flag(
        'DRIVER_CONTACT_REVIEW',
        'The contact value fails the application mobile rules.',
        'contactNumber',
      );
    if (!['Professional', 'Non-Professional'].includes(row.licenseType))
      flag(
        'LICENSE_TYPE_UNKNOWN',
        'The license type has no approved mapping.',
        'licenseType',
      );
    if (!['active', 'inactive'].includes(row.status))
      flag(
        'DRIVER_STATUS_UNKNOWN',
        'The driver status has no approved mapping.',
        'isActive',
      );
    checkTimestamps(flag, row);
    const birth = getDay(row.birthdate, flag, 'birthdate');
    const issued = getDay(row.issued, flag, 'licenseIssuedOn', false);
    const expires = getDay(row.expires, flag, 'licenseExpiresOn');
    if (birth && issued && issued <= birth)
      flag(
        'LICENSE_ISSUE_BEFORE_BIRTH',
        'The issue date must be checked against the license.',
        'licenseIssuedOn',
      );
    if (issued && expires && expires <= issued)
      flag(
        'LICENSE_DATE_ORDER',
        'Expiry must follow issuance.',
        'licenseExpiresOn',
      );
    if (expires && expires < asOf) expired++;
    if (
      expires &&
      Number(expires.slice(0, 4)) - Number(asOf.slice(0, 4)) > 20
    ) {
      flag(
        'LICENSE_EXPIRY_SUSPICIOUS',
        'The expiry year is more than 20 years beyond the audit date. Confirm it against the license.',
        'licenseExpiresOn',
      );
    }
    const key = toLicenseKey(row.license);
    if (exceedsCharacterLimit(key, LICENSE_KEY_LIMIT))
      flag(
        'NORMALIZED_KEY_TOO_LONG',
        'The normalized license exceeds 50 characters.',
        'licenseNumber',
      );
    if (!/[A-Z0-9]/.test(key))
      flag(
        'LICENSE_KEY_INVALID',
        'The license does not meet the application identity rules.',
        'licenseNumber',
      );
    return { key, flag };
  });
  checkDuplicates(
    licenseKeys.filter(({ key }) => Boolean(key)),
    'DUPLICATE_LICENSE_KEY',
    'licenseNumber',
  );
  return expired;
}

function checkComplianceRows(rows: AuditRows, anomalies: Anomaly[]): void {
  const details = new Map(
    rows.companyDetails.map((row) => [row.vehicleId, row]),
  );
  const active: { key: string; start: string; end: string; flag: Flag }[] = [];
  for (const row of rows.compliance) {
    const flag = forRecord(anomalies, row.table, row.id);
    checkTimestamps(flag, row);
    if (row.voided) getTimestampDay(row.deletedAt ?? null, flag, 'voidedAt');
    const start = getDay(row.start, flag, 'startDate');
    const end = getDay(row.end, flag, 'endDate');
    const detail = details.get(row.vehicleId);
    const candidate =
      row.table === 'insurance'
        ? detail?.insuranceNumber
        : detail?.registrationNumber;
    if (!candidate?.trim() || PLACEHOLDER.test(candidate.trim())) {
      flag(
        'COMPLIANCE_REFERENCE_CANDIDATE_MISSING',
        'Recover the reference number from a verified document.',
        'referenceNumber',
      );
    } else {
      flag(
        'COMPLIANCE_REFERENCE_UNVERIFIED',
        'Confirm the historical document reference independently of the current vehicle record.',
        'referenceNumber',
      );
    }
    if (!start || !end) continue;
    if (end <= start)
      flag(
        'COMPLIANCE_DATE_ORDER',
        'The period must end after its start.',
        'endDate',
      );
    else if (!row.voided)
      active.push({ key: `${row.table}:${row.vehicleId}`, start, end, flag });
  }
  const ends = new Map<string, string>();
  for (const { key, start, end, flag } of active.sort((a, b) =>
    a.start.localeCompare(b.start),
  )) {
    const previousEnd = ends.get(key);
    if (previousEnd && start < previousEnd)
      flag(
        'COMPLIANCE_ACTIVE_OVERLAP',
        'Active periods of this type overlap for the vehicle.',
        'startDate',
      );
    if (!previousEnd || end > previousEnd) ends.set(key, end);
  }
}

function checkJobDates(row: AuditRows['orders'][number], flag: Flag): void {
  checkTimestamps(flag, row);
  const requested = getTimestampDay(row.requestedAt, flag, 'dateRequested');
  const started = getTimestampDay(row.startedAt, flag, 'dateStarted', false);
  const completed = getTimestampDay(
    row.completedAt,
    flag,
    'dateCompleted',
    false,
  );
  const approved = getTimestampDay(row.approvedAt, flag, 'approvedAt', false);
  if (requested && started && started < requested)
    flag(
      'JOB_ORDER_START_BEFORE_REQUEST',
      'Work started before the request day.',
      'dateStarted',
      false,
    );
  if (requested && completed && completed < requested)
    flag(
      'JOB_ORDER_COMPLETION_BEFORE_REQUEST',
      'Work completed before the request day.',
      'dateCompleted',
      false,
    );
  if (started && completed && completed < started)
    flag(
      'JOB_ORDER_COMPLETION_BEFORE_START',
      'Work completed before the start day.',
      'dateCompleted',
      false,
    );
  if (approved && completed && approved > completed)
    flag(
      'JOB_ORDER_RETROSPECTIVE_APPROVAL',
      'Approval was recorded after the completion day.',
      'approvedAt',
      false,
    );
  if (row.status === 'Pending' && completed)
    flag(
      'JOB_ORDER_PENDING_WITH_COMPLETION',
      'A pending order records a completion date.',
      'dateCompleted',
      false,
    );
  if (row.status === 'Completed' && !started)
    flag(
      'JOB_ORDER_COMPLETED_WITHOUT_START',
      'The completed order has no valid start date.',
      'dateStarted',
      false,
    );
  if (row.status === 'Completed' && !completed)
    flag(
      'JOB_ORDER_COMPLETED_WITHOUT_DATE',
      'The completed order has no valid completion date.',
      'dateCompleted',
      false,
    );
}

function checkJobOrders(rows: AuditRows, anomalies: Anomaly[]) {
  const driverIds = new Set(rows.drivers.map((row) => row.id));
  const mechanicIds = new Set(rows.mechanicIds);
  const userIds = new Set(rows.users.map((row) => row.id));
  const highestSequenceByYear: Record<string, number> = {};
  const statusPairs: Record<string, number> = {};
  const numbers: { key: string; flag: Flag }[] = [];
  const sequences: { key: string; flag: Flag }[] = [];
  for (const row of rows.orders) {
    const flag = forRecord(anomalies, 'job_orders', row.id);
    const known =
      LEGACY_JOB_STATUSES.includes(row.status) &&
      ['Pending', 'Approved'].includes(row.approvalStatus);
    const pair = known
      ? `${row.status} / ${row.approvalStatus}`
      : 'Unrecognized';
    statusPairs[pair] = (statusPairs[pair] ?? 0) + 1;
    if (
      ![
        'Completed / Approved',
        'In Progress / Approved',
        'Pending / Approved',
      ].includes(pair)
    ) {
      flag(
        'JOB_ORDER_STATUS_REVIEW',
        'The status and approval combination requires manual review.',
        'status',
      );
    }
    if (!['Repair', 'Maintenance'].includes(row.serviceType))
      flag(
        'JOB_ORDER_SERVICE_TYPE_UNKNOWN',
        'The service type has no approved mapping.',
        'serviceType',
      );
    if (!row.complaint?.trim())
      flag(
        'JOB_ORDER_COMPLAINT_FALLBACK',
        'The approved missing-complaint text will be needed.',
        'complaint',
        false,
      );
    if (row.status === 'Completed' && !row.completedBy)
      flag(
        'JOB_ORDER_COMPLETION_ACTOR_MISSING',
        'The source has no recorded completion actor.',
        'completedBy',
        false,
      );
    if (row.approvalStatus === 'Approved' && !row.approvedBy)
      flag(
        'JOB_ORDER_APPROVAL_ACTOR_MISSING',
        'The source has no recorded approval actor.',
        'approvedBy',
        false,
      );
    if (!row.requestedBy)
      flag(
        'JOB_ORDER_CREATOR_UNRESOLVED',
        'The required creator has no requester candidate.',
        'requestedBy',
      );
    if (row.driverId && !driverIds.has(row.driverId))
      flag(
        'MISSING_SOURCE_REFERENCE',
        'The referenced driver is missing.',
        'driverId',
      );
    if (row.mechanicId && !mechanicIds.has(row.mechanicId))
      flag(
        'MISSING_SOURCE_REFERENCE',
        'The referenced mechanic is missing.',
        'mechanicId',
      );
    for (const [field, id] of Object.entries({
      requestedBy: row.requestedBy,
      approvedBy: row.approvedBy,
      completedBy: row.completedBy,
    })) {
      if (id && !userIds.has(id))
        flag(
          'MISSING_SOURCE_REFERENCE',
          'The referenced user is missing.',
          field,
        );
    }
    checkJobDates(row, flag);
    if (row.odometer !== null)
      parseDecimal(row.odometer, flag, 'odometer', 10, 1);
    checkText(flag, row.number, 'number', 20);
    numbers.push({ key: row.number, flag });
    const match = /^JO-(\d{4})-(\d+)$/.exec(row.number);
    const year = match?.[1];
    const sequence = Number(match?.[2]);
    if (
      !year ||
      Number(year) < 1 ||
      !Number.isInteger(sequence) ||
      sequence < 1 ||
      sequence > MAX_INT
    ) {
      flag(
        'JOB_ORDER_NUMBER_INVALID',
        'The order number needs a valid year and positive sequence.',
        'number',
      );
    } else {
      sequences.push({ key: `${year}:${String(sequence)}`, flag });
      highestSequenceByYear[year] = Math.max(
        highestSequenceByYear[year] ?? 0,
        sequence,
      );
    }
  }
  checkDuplicates(numbers, 'DUPLICATE_JOB_ORDER_NUMBER', 'number');
  checkDuplicates(sequences, 'DUPLICATE_JOB_ORDER_SEQUENCE', 'number');
  return { statusPairs, highestSequenceByYear };
}

function parseDecimal(
  value: string,
  flag: Flag,
  field: string,
  precision = 18,
  scale = 2,
): Prisma.Decimal | null {
  if (/^\d+(?:\.\d+)?$/.test(value)) {
    const decimal = new ExactDecimal(value);
    if (
      decimal.decimalPlaces() <= scale &&
      decimal.lt(`1e${String(precision - scale)}`)
    )
      return decimal;
  }
  flag(
    'DECIMAL_RANGE_OR_SCALE',
    'The value cannot fit the nonnegative destination decimal without a change.',
    field,
  );
  return null;
}

function reconcileFinancial(rows: AuditRows, anomalies: Anomaly[]) {
  let orderTotal = new ExactDecimal(0);
  let materialTotal = new ExactDecimal(0);
  let otherCostTotal = new ExactDecimal(0);
  let mismatchCount = 0;
  const lineNumbers: { key: string; flag: Flag }[] = [];
  const orderAmounts = new Map<string, Prisma.Decimal>();
  const incompleteOrderAmounts = new Set<string>();
  for (const row of rows.materials) {
    const flag = forRecord(anomalies, 'job_order_materials', row.id);
    checkTimestamps(flag, row);
    checkText(flag, row.description, 'description', 200);
    checkText(flag, row.unit, 'unit', 20);
    checkText(flag, row.remarks, 'remarks', 500, false);
    const line = Number(row.line);
    if (!/^\d+$/.test(row.line) || line < 1 || line > MAX_INT)
      flag(
        'MATERIAL_LINE_NUMBER_INVALID',
        'The line number needs a positive PostgreSQL integer.',
        'lineNo',
      );
    else lineNumbers.push({ key: `${row.orderId}:${String(line)}`, flag });
    const quantity = parseDecimal(row.quantity, flag, 'quantity', 12, 2);
    if (quantity?.isZero())
      flag(
        'MATERIAL_QUANTITY_ZERO',
        'A material quantity must be positive.',
        'quantity',
      );
    const price = parseDecimal(row.unitPrice, flag, 'unitPrice');
    const total = parseDecimal(row.total, flag, 'lineTotal');
    if (!total) {
      incompleteOrderAmounts.add(row.orderId);
      continue;
    }
    if (
      quantity &&
      price &&
      !total.eq(
        quantity.times(price).toDecimalPlaces(2, ExactDecimal.ROUND_HALF_UP),
      )
    ) {
      mismatchCount++;
      flag(
        'FINANCIAL_LINE_TOTAL',
        'The stored generated total differs from rounded quantity times unit price.',
        'lineTotal',
      );
    }
    materialTotal = materialTotal.plus(total);
    orderAmounts.set(
      row.orderId,
      (orderAmounts.get(row.orderId) ?? new ExactDecimal(0)).plus(total),
    );
  }
  checkDuplicates(lineNumbers, 'DUPLICATE_MATERIAL_LINE_NUMBER', 'lineNo');
  for (const row of rows.orders) {
    const flag = forRecord(anomalies, 'job_orders', row.id);
    const materials = parseDecimal(row.materialsCost, flag, 'materialsCost');
    const other = parseDecimal(row.otherCost, flag, 'otherCost');
    const total = parseDecimal(row.totalCost, flag, 'totalCost');
    if (
      materials &&
      !incompleteOrderAmounts.has(row.id) &&
      !materials.eq(orderAmounts.get(row.id) ?? 0)
    ) {
      mismatchCount++;
      flag(
        'FINANCIAL_MATERIAL_SUM',
        'The stored order material cost differs from the sum of stored lines.',
        'materialsCost',
      );
    }
    if (total && materials && other && !total.eq(materials.plus(other))) {
      mismatchCount++;
      flag(
        'FINANCIAL_ORDER_TOTAL',
        'The stored order total differs from material cost plus other cost.',
        'totalCost',
      );
    }
    if (other) otherCostTotal = otherCostTotal.plus(other);
    if (total) orderTotal = orderTotal.plus(total);
  }
  const invalidAmountCount = anomalies.filter(
    ({ code, field }) =>
      code === 'DECIMAL_RANGE_OR_SCALE' && field !== 'odometer',
  ).length;
  return {
    orderCount: rows.orders.length,
    materialCount: rows.materials.length,
    mismatchCount,
    orderTotal: orderTotal.toFixed(2),
    materialTotal: materialTotal.toFixed(2),
    otherCostTotal: otherCostTotal.toFixed(2),
    invalidAmountCount,
    reconciliationComplete: invalidAmountCount === 0,
  };
}

function checkFileActors(rows: AuditRows, anomalies: Anomaly[]): void {
  const users = new Set(rows.users.map((row) => row.id));
  for (const row of rows.receipts) {
    const flag = forRecord(anomalies, 'jo_receipt', row.id);
    if (!row.uploadedBy || !users.has(row.uploadedBy))
      flag(
        'RECEIPT_UPLOADER_UNRESOLVED',
        'A verified receipt uploader is required.',
        'uploadedBy',
      );
    checkText(flag, row.originalName, 'originalName', 255);
    getTimestampDay(row.createdAt, flag, 'createdAt');
    if (!/^\d+$/.test(row.size) || Number(row.size) < 1)
      flag(
        'RECEIPT_SIZE_METADATA_INVALID',
        'Verify the original file and expected size.',
        'fileSize',
      );
  }
  for (const row of [
    ...rows.drivers.map((item) => ({ ...item, table: 'drivers' })),
    ...rows.compliance,
  ]) {
    if (row.userId && !users.has(row.userId)) {
      forRecord(anomalies, row.table, row.id)(
        'MISSING_SOURCE_REFERENCE',
        'The candidate historical uploader is absent from the source.',
        'userId',
      );
    }
  }
}

export function auditSource(rows: AuditRows, asOf: string) {
  const anomalies: Anomaly[] = [];
  checkVehicleRows(rows, anomalies);
  const expiredLicenses = checkDriverRows(rows, anomalies, asOf);
  checkComplianceRows(rows, anomalies);
  const jobOrders = checkJobOrders(rows, anomalies);
  const financial = reconcileFinancial(rows, anomalies);
  checkFileActors(rows, anomalies);
  const supporting = {
    companies: rows.companyIds.length,
    categories: new Set(
      rows.companyDetails
        .map((row) => row.category?.trim().toLowerCase())
        .filter(Boolean),
    ).size,
    partners: new Set(
      [...rows.companyDetails, ...rows.drivers]
        .map((row) => row.partner?.trim().toLowerCase())
        .filter(Boolean),
    ).size,
    sourceDepartmentsMatched: rows.departments.length,
    candidateUsersFound: rows.users.length,
    mechanics: rows.mechanicIds.length,
  };
  return { asOf, expiredLicenses, jobOrders, financial, supporting, anomalies };
}
