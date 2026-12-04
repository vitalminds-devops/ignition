import { createHash } from 'node:crypto';
import { toLicenseKey } from '#src/drivers/driver-rules.js';
import { toPlateKey } from '#src/vehicles/vehicle-status.js';
import type { auditFiles } from './audit-files.js';
import type { auditSource } from './audit.js';
import { InspectionError } from './config.js';
import type { MigrationConfig } from './config.js';
import type { AuditRows } from './extract-audit.js';
import {
  BUSINESS_TABLES,
  type Anomaly,
  type summarizeInventory,
} from './inventory.js';
import type { validateResolutions } from './resolutions.js';
import { withTargetInspection } from './target.js';
import type { applyReviewedInputs } from './reviewed-inputs.js';

type Table = (typeof BUSINESS_TABLES)[number];
type IdentityTable = 'vehicles' | 'drivers' | 'job_orders';
type Inventory = ReturnType<typeof summarizeInventory>['inventory'];
type Files = Awaited<ReturnType<typeof auditFiles>>;

interface IdentityKey {
  table: IdentityTable;
  id: string;
  value: string;
  sequence?: { year: number; seq: number };
}
interface Match {
  sourceTable: IdentityTable;
  legacyId: string;
  targetId: string;
  kind: 'NATURAL_KEY' | 'SEQUENCE_COLLISION';
}
interface Counter {
  year: number;
  current: number;
  highestExisting: number;
  highestSource: number;
  proposedFloor: number;
}
type Target =
  | { status: 'NOT_CONFIGURED' }
  | {
      status: 'UNAVAILABLE' | 'CHECKED';
      fingerprint: string | null;
      vehicleCount: number | null;
      missingTables: string[];
      missingConstraints: string[];
      unreadableTables: string[];
      matches: Match[];
      counters: Counter[];
    };

export function fingerprintPlanValue(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function getIdentityKeys(rows: AuditRows): IdentityKey[] {
  return [
    ...rows.vehicles.map((row): IdentityKey => ({
      table: 'vehicles',
      id: row.id,
      value: toPlateKey(row.plate),
    })),
    ...rows.drivers.map((row): IdentityKey => ({
      table: 'drivers',
      id: row.id,
      value: toLicenseKey(row.license),
    })),
    ...rows.orders.map((row): IdentityKey => {
      const parsed = /^JO-(\d{4})-(\d+)$/.exec(row.number);
      const year = Number(parsed?.[1]);
      const seq = Number(parsed?.[2]);
      const sequence =
        year > 0 && Number.isInteger(seq) && seq > 0 && seq <= 2_147_483_647
          ? { year, seq }
          : undefined;
      return { table: 'job_orders', id: row.id, value: row.number, sequence };
    }),
  ].filter(({ value }) => Boolean(value));
}

export async function readPlanTarget(
  config: MigrationConfig['target'],
  keys: IdentityKey[],
  sourceFloors: Record<string, number>,
  requireReadOnlyRole = false,
): Promise<Target> {
  return withTargetInspection(config, async (tx, inspection) => {
    if (
      requireReadOnlyRole &&
      inspection.tables.some(
        ({ canInsert, canUpdate, canDelete }) =>
          canInsert || canUpdate || canDelete,
      )
    )
      throw new InspectionError(
        'Use a development planning role without write privileges on application tables.',
        2,
      );
    const requestedTables = [
      'vehicles',
      'drivers',
      'job_orders',
      'document_counters',
    ];
    const unreadableTables = requestedTables.filter(
      (name) =>
        !inspection.tables.some(
          (table) =>
            table.name === name && table.canSelect && !table.hasRowSecurity,
        ),
    );
    const schema = {
      missingTables: inspection.missingTables,
      missingConstraints: inspection.missingConstraints,
      vehicleCount: inspection.vehicleCount,
      unreadableTables,
    };
    if (
      schema.missingTables.length ||
      schema.missingConstraints.length ||
      unreadableTables.length
    ) {
      return {
        ...schema,
        status: 'UNAVAILABLE',
        fingerprint: fingerprintPlanValue(inspection),
        matches: [],
        counters: [],
      };
    }
    const years = Object.keys(sourceFloors).map(Number);
    const identities = (table: IdentityTable) =>
      keys.filter((key) => key.table === table).map(({ value }) => value);
    const [vehicles, drivers, orders, counters, yearMax] = await Promise.all([
      tx.vehicle.findMany({
        where: { plateKey: { in: identities('vehicles') } },
        select: { id: true, plateKey: true, updatedAt: true },
        orderBy: { id: 'asc' },
      }),
      tx.driver.findMany({
        where: { licenseKey: { in: identities('drivers') } },
        select: { id: true, licenseKey: true, updatedAt: true },
        orderBy: { id: 'asc' },
      }),
      tx.jobOrder.findMany({
        where: {
          OR: [
            { number: { in: identities('job_orders') } },
            ...keys.flatMap(({ sequence }) =>
              sequence
                ? [{ numberYear: sequence.year, numberSeq: sequence.seq }]
                : [],
            ),
          ],
        },
        select: {
          id: true,
          number: true,
          numberYear: true,
          numberSeq: true,
          updatedAt: true,
        },
        orderBy: { id: 'asc' },
      }),
      tx.documentCounter.findMany({
        where: { type: 'JOB_ORDER', year: { in: years } },
        select: { year: true, lastValue: true },
        orderBy: { year: 'asc' },
      }),
      tx.jobOrder.groupBy({
        by: ['numberYear'],
        where: { numberYear: { in: years } },
        _max: { numberSeq: true },
        orderBy: { numberYear: 'asc' },
      }),
    ]);
    const byKey: Record<IdentityTable, Map<string, string>> = {
      vehicles: new Map(vehicles.map(({ id, plateKey }) => [plateKey, id])),
      drivers: new Map(drivers.map(({ id, licenseKey }) => [licenseKey, id])),
      job_orders: new Map(orders.map(({ id, number }) => [number, id])),
    };
    const matches: Match[] = [];
    for (const key of keys) {
      const { table: sourceTable, id: legacyId } = key;
      const direct = byKey[sourceTable].get(key.value);
      if (direct)
        matches.push({
          sourceTable,
          legacyId,
          targetId: direct,
          kind: 'NATURAL_KEY',
        });
      const sequence = key.sequence;
      if (!sequence) continue;
      const collision = orders.find(
        (row) =>
          row.numberYear === sequence.year &&
          row.numberSeq === sequence.seq &&
          row.id !== direct,
      );
      if (collision)
        matches.push({
          sourceTable,
          legacyId,
          targetId: collision.id,
          kind: 'SEQUENCE_COLLISION',
        });
    }
    return {
      ...schema,
      status: 'CHECKED',
      matches,
      fingerprint: fingerprintPlanValue({
        inspection,
        vehicles,
        drivers,
        orders,
        counters,
        yearMax,
      }),
      counters: years.map((year) => {
        const current =
          counters.find((row) => row.year === year)?.lastValue ?? 0;
        const highestExisting =
          yearMax.find((row) => row.numberYear === year)?._max.numberSeq ?? 0;
        const highestSource = sourceFloors[String(year)];
        return {
          year,
          current,
          highestExisting,
          highestSource,
          proposedFloor: Math.max(current, highestExisting, highestSource),
        };
      }),
    };
  });
}

interface PlanEntry {
  sourceTable: Table;
  legacyId: string;
  disposition:
    'CREATE_CANDIDATE' | 'MATCH_CANDIDATE' | 'BLOCKED' | 'DEFERRED_BY_SCOPE';
  reasons: string[];
}
interface PlanInput {
  sourceFingerprint: string;
  configurationFingerprint: string;
  resolutionFingerprint: string;
  inventory: Inventory;
  rows: AuditRows;
  metrics: Pick<
    ReturnType<typeof auditSource>,
    'asOf' | 'financial' | 'jobOrders' | 'supporting'
  >;
  anomalies: Anomaly[];
  resolutions: ReturnType<typeof validateResolutions>;
  files: Files | null;
  target: Target;
  scopeDecisions?: ReturnType<typeof applyReviewedInputs>['summary'];
}

function recordKey(table: string, id: string): string {
  return `${table}:${id}`;
}

function getDispositions(input: PlanInput, anomalies: Anomaly[]): PlanEntry[] {
  const entries: PlanEntry[] = [];
  const alreadyPlanned = new Map<string, PlanEntry>();
  const sourceBlocks = new Map<string, string[]>();
  const parents = new Map<string, string>([
    ...input.rows.compliance.map((row): [string, string] => [
      recordKey(row.table, row.id),
      recordKey('vehicles', row.vehicleId),
    ]),
    ...input.rows.orders.map((row): [string, string] => [
      recordKey('job_orders', row.id),
      recordKey('vehicles', row.vehicleId),
    ]),
    ...input.rows.materials.map((row): [string, string] => [
      recordKey('job_order_materials', row.id),
      recordKey('job_orders', row.orderId),
    ]),
    ...input.rows.receipts.map((row): [string, string] => [
      recordKey('jo_receipt', row.id),
      recordKey('job_orders', row.orderId),
    ]),
  ]);
  for (const anomaly of anomalies) {
    const details =
      anomaly.sourceTable === 'company_vehicles'
        ? input.rows.companyDetails.find((row) => row.id === anomaly.legacyId)
        : undefined;
    const key = details
      ? recordKey('vehicles', details.vehicleId)
      : recordKey(anomaly.sourceTable, anomaly.legacyId);
    sourceBlocks.set(key, [...(sourceBlocks.get(key) ?? []), anomaly.code]);
  }
  const target = input.target;
  for (const sourceTable of BUSINESS_TABLES) {
    const row = input.inventory[sourceTable];
    for (const legacyId of row.deferredIds)
      entries.push({
        sourceTable,
        legacyId,
        disposition: 'DEFERRED_BY_SCOPE',
        reasons: [],
      });
    for (const legacyId of row.unclassifiedIds)
      entries.push({
        sourceTable,
        legacyId,
        disposition: 'BLOCKED',
        reasons: ['UNCLASSIFIED_SCOPE'],
      });
    for (const legacyId of row.inScopeIds) {
      const key = recordKey(sourceTable, legacyId);
      const parentKey = parents.get(key);
      const parent = parentKey ? alreadyPlanned.get(parentKey) : undefined;
      const reasons = [...(sourceBlocks.get(key) ?? [])];
      const match =
        target.status === 'CHECKED'
          ? target.matches.find(
              (candidate) =>
                candidate.sourceTable === sourceTable &&
                candidate.legacyId === legacyId,
            )
          : undefined;
      if (target.status !== 'CHECKED') reasons.push('TARGET_NOT_VERIFIED');
      if (parent && parent.disposition !== 'CREATE_CANDIDATE')
        reasons.push('PARENT_REQUIRES_REVIEW');
      if (
        match?.kind === 'SEQUENCE_COLLISION' ||
        (target.status === 'CHECKED' &&
          target.matches.some(
            (item) =>
              item.sourceTable === sourceTable &&
              item.legacyId === legacyId &&
              item.kind === 'SEQUENCE_COLLISION',
          ))
      )
        reasons.push('TARGET_ORDER_SEQUENCE_COLLISION');
      let disposition: PlanEntry['disposition'] = match
        ? 'MATCH_CANDIDATE'
        : 'CREATE_CANDIDATE';
      if (reasons.length) disposition = 'BLOCKED';
      const entry: PlanEntry = {
        sourceTable,
        legacyId,
        disposition,
        reasons: [...new Set(reasons)],
      };
      entries.push(entry);
      alreadyPlanned.set(key, entry);
    }
  }
  return entries;
}

export function buildMigrationPlan(input: PlanInput) {
  const anomalies = [
    ...input.anomalies,
    ...(input.files?.anomalies ?? []),
  ].filter(({ blocking }) => blocking);
  const dispositions = getDispositions(input, anomalies);
  const blockers: string[] = [];
  if (input.target.status !== 'CHECKED') blockers.push('TARGET_NOT_VERIFIED');
  if (!input.files || input.files.skippedUnsafeEntries)
    blockers.push('FILE_INPUT_NOT_FULLY_VERIFIED');
  if (input.resolutions.pending || input.resolutions.issues.length)
    blockers.push('RESOLUTIONS_PENDING_OR_INVALID');
  if (input.resolutions.accepted > (input.resolutions.applied?.length ?? 0))
    blockers.push('APPROVALS_REQUIRE_MAPPING_VALIDATION');
  if (
    anomalies.length ||
    dispositions.some(({ disposition }) => disposition === 'BLOCKED')
  )
    blockers.push('RECORDS_BLOCKED');
  if (dispositions.some(({ disposition }) => disposition === 'MATCH_CANDIDATE'))
    blockers.push('TARGET_MATCHES_REQUIRE_IDENTITY_REVIEW');
  const plan = {
    version: 1,
    status: blockers.length ? 'BLOCKED' : 'REVIEW_REQUIRED',
    fingerprints: {
      source: input.sourceFingerprint,
      configuration: input.configurationFingerprint,
      resolutions: input.resolutionFingerprint,
      attachments: input.files
        ? fingerprintPlanValue({
            ...input.files,
            entries: input.files.entries.map(
              ({ sourcePath: _path, ...entry }) => entry,
            ),
          })
        : null,
      target:
        input.target.status === 'NOT_CONFIGURED'
          ? null
          : input.target.fingerprint,
    },
    blockers,
    scopeDecisions: input.scopeDecisions,
    metrics: input.metrics,
    dispositions,
    target: input.target,
    resolutionReview: input.resolutions,
    blockingAnomalies: anomalies,
    attachments: input.files
      ? {
          references: input.files.references,
          matches: input.files.matchedPhysicalFiles,
          verified: input.files.entries.filter(
            ({ status }) => status === 'VERIFIED',
          ).length,
        }
      : null,
  };
  return { ...plan, planFingerprint: fingerprintPlanValue(plan) };
}
