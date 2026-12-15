import { createHash } from 'node:crypto';
import { toE164Mobile, toLicenseKey } from '#src/drivers/driver-rules.js';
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
  identityValue?: string;
  targetSnapshotFingerprint?: string;
  differences?: string[];
  blockingReasons?: string[];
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
  rows: AuditRows,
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
        select: {
          id: true,
          plateKey: true,
          ownership: true,
          brand: true,
          model: true,
          hasTopLoad: true,
          updatedAt: true,
        },
        orderBy: { id: 'asc' },
      }),
      tx.driver.findMany({
        where: { licenseKey: { in: identities('drivers') } },
        select: {
          id: true,
          licenseKey: true,
          firstName: true,
          middleName: true,
          lastName: true,
          contactNumber: true,
          birthdate: true,
          licenseType: true,
          licenseIssuedOn: true,
          licenseExpiresOn: true,
          isActive: true,
          updatedAt: true,
        },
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
          vehicle: { select: { plateKey: true } },
          driver: { select: { licenseKey: true } },
          materialsCost: true,
          otherCost: true,
          totalCost: true,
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
    const differences = (sourceTable: IdentityTable, legacyId: string) => {
      if (sourceTable === 'vehicles') {
        const source = rows.vehicles.find((row) => row.id === legacyId);
        const target = vehicles.find(
          (row) =>
            row.id === byKey.vehicles.get(toPlateKey(source?.plate ?? '')),
        );
        if (!source || !target) return [];
        return [
          ...(source.brand !== target.brand ? ['brand'] : []),
          ...(source.model !== target.model ? ['model'] : []),
          ...(Boolean(source.topLoad) !== target.hasTopLoad
            ? ['hasTopLoad']
            : []),
        ];
      }
      if (sourceTable === 'drivers') {
        const source = rows.drivers.find((row) => row.id === legacyId);
        const target = drivers.find(
          (row) =>
            row.id === byKey.drivers.get(toLicenseKey(source?.license ?? '')),
        );
        if (!source || !target) return [];
        const sourceBirthdate = source.birthdate.slice(0, 10);
        const targetBirthdate = target.birthdate.toISOString().slice(0, 10);
        return [
          ...(source.firstName !== target.firstName ? ['firstName'] : []),
          ...(source.middleName !== target.middleName ? ['middleName'] : []),
          ...(source.lastName !== target.lastName ? ['lastName'] : []),
          ...((toE164Mobile(source.contact) ?? source.contact) !==
          target.contactNumber
            ? ['contactNumber']
            : []),
          ...(sourceBirthdate !== targetBirthdate ? ['birthdate'] : []),
          ...((source.licenseType === 'Professional'
            ? 'PROFESSIONAL'
            : 'NON_PROFESSIONAL') !== target.licenseType
            ? ['licenseType']
            : []),
          ...((source.issued?.slice(0, 10) ?? '') !==
          (target.licenseIssuedOn?.toISOString().slice(0, 10) ?? '')
            ? ['licenseIssuedOn']
            : []),
          ...((source.expires?.slice(0, 10) ?? '') !==
          target.licenseExpiresOn.toISOString().slice(0, 10)
            ? ['licenseExpiresOn']
            : []),
          ...((source.status === 'active') !== target.isActive
            ? ['isActive']
            : []),
        ];
      }
      const source = rows.orders.find((row) => row.id === legacyId);
      const target = orders.find(
        (row) => row.id === byKey.job_orders.get(source?.number ?? ''),
      );
      if (!source || !target) return [];
      return [
        ...(target.vehicle.plateKey !==
        toPlateKey(
          rows.vehicles.find(({ id }) => id === source.vehicleId)?.plate ?? '',
        )
          ? ['vehicleId']
          : []),
        ...((target.driver?.licenseKey ?? null) !==
        (source.driverId
          ? toLicenseKey(
              rows.drivers.find(({ id }) => id === source.driverId)?.license ??
                '',
            )
          : null)
          ? ['driverId']
          : []),
        ...(!target.materialsCost.equals(source.materialsCost)
          ? ['materialsCost']
          : []),
        ...(!target.otherCost.equals(source.otherCost) ? ['otherCost'] : []),
        ...(!target.totalCost.equals(source.totalCost) ? ['totalCost'] : []),
      ];
    };
    for (const key of keys) {
      const { table: sourceTable, id: legacyId } = key;
      const direct = byKey[sourceTable].get(key.value);
      const snapshot =
        sourceTable === 'vehicles'
          ? vehicles.find(({ id }) => id === direct)
          : sourceTable === 'drivers'
            ? drivers.find(({ id }) => id === direct)
            : orders.find(({ id }) => id === direct);
      const fieldDifferences = differences(sourceTable, legacyId);
      if (direct)
        matches.push({
          sourceTable,
          legacyId,
          targetId: direct,
          kind: 'NATURAL_KEY',
          identityValue: key.value,
          targetSnapshotFingerprint: snapshot
            ? fingerprintPlanValue(snapshot)
            : undefined,
          differences: fieldDifferences,
          blockingReasons:
            sourceTable === 'vehicles' &&
            vehicles.find(({ id }) => id === direct)?.ownership !== 'COMPANY'
              ? ['TARGET_VEHICLE_OWNERSHIP_MISMATCH']
              : sourceTable === 'job_orders' &&
                  fieldDifferences.some((field) =>
                    ['vehicleId', 'driverId'].includes(field),
                  )
                ? ['TARGET_JOB_ORDER_RELATIONSHIP_MISMATCH']
                : [],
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
      reasons.push(...(match?.blockingReasons ?? []));
      if (
        parent?.disposition === 'MATCH_CANDIDATE' &&
        [
          'insurance',
          'registration',
          'job_orders',
          'job_order_materials',
          'jo_receipt',
        ].includes(sourceTable)
      )
        reasons.push('MATCHED_PARENT_CHILD_MERGE_REQUIRES_REVIEW');
      else if (parent && parent.disposition === 'BLOCKED')
        reasons.push('PARENT_REQUIRES_REVIEW');
      if (
        match?.sourceTable === 'drivers' &&
        input.files?.entries.some(
          (file) =>
            file.sourceTable === 'drivers' && file.legacyId === legacyId,
        )
      )
        reasons.push('MATCHED_DRIVER_ATTACHMENTS_REQUIRE_REVIEW');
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
