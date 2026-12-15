import { createHash } from 'node:crypto';
import { z } from 'zod';
import { InspectionError } from './config.js';
import { BUSINESS_TABLES, type Anomaly } from './inventory.js';
import type { LegacyReader } from './legacy.js';

const SOURCE_TABLES = [...BUSINESS_TABLES, 'company_vehicles'] as const;
const KEY = {
  sourceTable: z.enum(SOURCE_TABLES),
  legacyId: z.string().regex(/^\d+$/),
  code: z.string().regex(/^[A-Z_]+$/),
  field: z
    .string()
    .regex(/^[a-zA-Z][a-zA-Z0-9_]*$/)
    .nullable(),
  sourceFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
};
const nonBlank = z.string().trim().min(1);
const pending = z.strictObject({
  ...KEY,
  status: z.literal('PENDING'),
  approvedValue: z.null(),
  reason: z.null(),
  evidenceReference: z.null(),
  approvedBy: z.null(),
  approvedAt: z.null(),
});
const approved = z.strictObject({
  ...KEY,
  status: z.literal('APPROVED'),
  approvedValue: z.json().refine((value) => value !== null),
  reason: nonBlank.max(2000),
  evidenceReference: nonBlank.max(1000),
  approvedBy: nonBlank.max(200),
  approvedAt: z.iso.datetime({ offset: true }),
});
const resolutionFile = z.strictObject({
  version: z.literal(1),
  resolutions: z.array(z.discriminatedUnion('status', [pending, approved])),
});
type Template = { version: 1; resolutions: z.output<typeof pending>[] };

type IssueCode =
  | 'INVALID_RESOLUTION_FILE'
  | 'DUPLICATE_DECISION'
  | 'UNKNOWN_FINDING'
  | 'STALE_FINGERPRINT'
  | 'INVALID_APPROVED_VALUE'
  | 'DOCUMENT_EVIDENCE_UNVERIFIED';
interface Issue {
  code: IssueCode;
  sourceTable?: string;
  legacyId?: string;
  finding?: string;
  field?: string | null;
}

function hash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

type SourceTable = (typeof SOURCE_TABLES)[number];

function readSourceRows(
  read: LegacyReader,
  table: SourceTable,
  ids: string[],
): Promise<(Record<string, unknown> & { recordId: string })[]> {
  // The identifier comes only from the built-in business-table allowlist.
  if (!ids.length) return Promise.resolve([]);
  return read(
    `SELECT CAST(src.id AS CHAR) AS recordId, src.* FROM ${table} AS src WHERE src.id IN (?) ORDER BY src.id`,
    [ids],
  );
}

export async function fingerprintSourceScope(
  read: LegacyReader,
  scope: Record<SourceTable, string[]>,
): Promise<string> {
  const hashes = [];
  for (const table of SOURCE_TABLES) {
    const rows = await readSourceRows(read, table, scope[table]);
    hashes.push([table, rows.map(fingerprintRow)]);
  }
  return hash(hashes);
}

export function fingerprintRow(row: Record<string, unknown>): string {
  return hash(
    Object.entries(row).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
}

function resolutionKey(
  value: Pick<
    z.output<typeof pending>,
    'sourceTable' | 'legacyId' | 'code' | 'field'
  >,
): string {
  return JSON.stringify([
    value.sourceTable,
    value.legacyId,
    value.code,
    value.field,
  ]);
}

function keyForRecord(table: string, id: string): string {
  return `${table}:${id}`;
}

export function createResolutionTemplate(
  anomalies: Anomaly[],
  fingerprints: ReadonlyMap<string, string>,
): Template {
  const entries = new Map<string, z.output<typeof pending>>();
  for (const finding of anomalies.filter(
    ({ resolutionRequired }) => resolutionRequired,
  )) {
    const sourceFingerprint = fingerprints.get(
      keyForRecord(finding.sourceTable, finding.legacyId),
    );
    const entry = pending.safeParse({
      sourceTable: finding.sourceTable,
      legacyId: finding.legacyId,
      code: finding.code,
      field: finding.field ?? null,
      sourceFingerprint,
      status: 'PENDING',
      approvedValue: null,
      reason: null,
      evidenceReference: null,
      approvedBy: null,
      approvedAt: null,
    });
    if (!entry.success)
      throw new InspectionError(
        'A source finding could not be fingerprinted. Rerun the audit against a supported snapshot.',
      );
    entries.set(resolutionKey(entry.data), entry.data);
  }
  return { version: 1, resolutions: [...entries.values()] };
}

function checkApprovedValue(entry: z.output<typeof approved>): boolean {
  const value = entry.approvedValue;
  if (
    [
      'INVALID_CALENDAR_DATE',
      'LICENSE_DATE_ORDER',
      'LICENSE_ISSUE_BEFORE_BIRTH',
      'LICENSE_EXPIRY_SUSPICIOUS',
    ].includes(entry.code)
  ) {
    return (
      typeof value === 'string' &&
      !value.startsWith('0000-') &&
      z.iso.date().safeParse(value).success
    );
  }
  if (entry.code === 'INVALID_TIMESTAMP')
    return z.iso.datetime({ offset: true }).safeParse(value).success;
  if (entry.field === 'referenceNumber')
    return nonBlank.max(50).safeParse(value).success;
  if (entry.code === 'JOB_ORDER_STATUS_REVIEW') {
    return z
      .enum([
        'DRAFT',
        'FOR_APPROVAL',
        'APPROVED',
        'IN_PROGRESS',
        'ON_HOLD',
        'COMPLETED',
        'CANCELLED',
      ])
      .safeParse(value).success;
  }
  return typeof value !== 'string' || nonBlank.safeParse(value).success;
}

export function validateResolutions(
  template: Template,
  input: unknown,
  documents?:
    | readonly {
        sourceTable: string;
        legacyId: string;
        status: string;
        sha256?: string;
      }[]
    | null,
): { accepted: number; pending: number; issues: Issue[]; applied?: string[] } {
  const parsed = resolutionFile.safeParse(input);
  if (!parsed.success)
    return {
      accepted: 0,
      pending: template.resolutions.length,
      issues: [{ code: 'INVALID_RESOLUTION_FILE' }],
    };
  const expected = new Map(
    template.resolutions.map((entry) => [resolutionKey(entry), entry]),
  );
  const seen = new Set<string>();
  const accepted = new Set<string>();
  const applied = new Set<string>();
  const issues: Issue[] = [];
  for (const entry of parsed.data.resolutions) {
    const key = resolutionKey(entry);
    const current = expected.get(key);
    const identity = {
      sourceTable: entry.sourceTable,
      legacyId: entry.legacyId,
      finding: entry.code,
      field: entry.field,
    };
    if (seen.has(key)) {
      accepted.delete(key);
      applied.delete(key);
      issues.push({ ...identity, code: 'DUPLICATE_DECISION' });
      continue;
    }
    seen.add(key);
    if (!current) issues.push({ ...identity, code: 'UNKNOWN_FINDING' });
    else if (current.sourceFingerprint !== entry.sourceFingerprint)
      issues.push({ ...identity, code: 'STALE_FINGERPRINT' });
    else if (entry.status === 'APPROVED') {
      if (!checkApprovedValue(entry)) {
        issues.push({ ...identity, code: 'INVALID_APPROVED_VALUE' });
        continue;
      }
      const isComplianceReference =
        entry.field === 'referenceNumber' &&
        (entry.sourceTable === 'insurance' ||
          entry.sourceTable === 'registration') &&
        [
          'COMPLIANCE_REFERENCE_UNVERIFIED',
          'COMPLIANCE_REFERENCE_CANDIDATE_MISSING',
        ].includes(entry.code);
      if (isComplianceReference && documents !== undefined) {
        const document = documents?.find(
          (item) =>
            item.sourceTable === entry.sourceTable &&
            item.legacyId === entry.legacyId,
        );
        if (
          !document?.sha256 ||
          document.status !== 'VERIFIED' ||
          entry.evidenceReference !== `sha256:${document.sha256}`
        ) {
          issues.push({ ...identity, code: 'DOCUMENT_EVIDENCE_UNVERIFIED' });
          continue;
        }
        applied.add(key);
      }
      accepted.add(key);
    }
  }
  return {
    accepted: accepted.size,
    pending: expected.size - accepted.size,
    issues,
    applied: [...applied],
  };
}

export function excludeAppliedFindings(
  findings: Anomaly[],
  validation: ReturnType<typeof validateResolutions>,
): Anomaly[] {
  const applied = new Set(validation.applied);
  return findings.filter(
    (finding) =>
      !applied.has(
        JSON.stringify([
          finding.sourceTable,
          finding.legacyId,
          finding.code,
          finding.field ?? null,
        ]),
      ),
  );
}

export async function fingerprintFindings(
  read: LegacyReader,
  anomalies: Pick<Anomaly, 'sourceTable' | 'legacyId' | 'resolutionRequired'>[],
): Promise<Map<string, string>> {
  const fingerprints = new Map<string, string>();
  const needsResolution = anomalies.filter(
    ({ resolutionRequired }) => resolutionRequired,
  );
  const companyDetails = new Map<string, string[]>();
  const periods: { key: string; rowHash: string; vehicleId: string }[] = [];
  // Identifiers come only from the built-in business table allowlist. Source rows stay in memory.
  for (const table of SOURCE_TABLES) {
    const ids = [
      ...new Set(
        needsResolution
          .filter((item) => item.sourceTable === table)
          .map(({ legacyId }) => legacyId),
      ),
    ];
    const rows = await readSourceRows(read, table, ids);
    for (const { recordId, ...row } of rows) {
      const key = keyForRecord(table, recordId);
      const rowHash = fingerprintRow(row);
      if (table === 'insurance' || table === 'registration')
        periods.push({ key, rowHash, vehicleId: String(row.vehicle_id) });
      else fingerprints.set(key, rowHash);
    }
  }
  const vehicleIds = [...new Set(periods.map(({ vehicleId }) => vehicleId))];
  if (vehicleIds.length) {
    const details = await read<Record<string, unknown> & { vehicleId: string }>(
      'SELECT CAST(src.vehicle_id AS CHAR) AS vehicleId, src.* FROM company_vehicles AS src WHERE src.vehicle_id IN (?) ORDER BY src.id',
      [vehicleIds],
    );
    for (const { vehicleId, ...row } of details) {
      const existing = companyDetails.get(vehicleId) ?? [];
      companyDetails.set(vehicleId, [...existing, fingerprintRow(row)]);
    }
  }
  for (const { key, rowHash, vehicleId } of periods) {
    fingerprints.set(key, hash([rowHash, companyDetails.get(vehicleId) ?? []]));
  }
  return fingerprints;
}
