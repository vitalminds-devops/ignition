import { createHash, randomBytes } from 'node:crypto';
import {
  link,
  lstat,
  mkdir,
  readFile,
  realpath,
  stat,
  writeFile,
} from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { hash } from 'argon2';
import { Prisma } from '#src/generated/prisma/client.js';
import { z } from 'zod';
import { createPrismaClient } from '#src/prisma/prisma-client.js';
import { InspectionError, readConfig } from './config.js';
import type { MigrationConfig } from './config.js';
import { fingerprintPlanValue } from './plan.js';
import type { buildMigrationPlan } from './plan.js';
import { mapRehearsal } from './rehearsal-mapping.js';

type Payload = ReturnType<typeof mapRehearsal>;
type Document = Payload['documents'][number];
type Plan = ReturnType<typeof buildMigrationPlan>;
type Tx = Prisma.TransactionClient;
export const REHEARSAL_TABLE_LOCK = Prisma.sql`LOCK TABLE vehicles, document_counters, job_orders, job_order_materials, files, drivers, compliance_periods, job_order_receipts, mechanics, users, lookup_values IN SHARE ROW EXCLUSIVE MODE`;
const database = 'vms_migration_rehearsal';
const lock = 619210804;
const timeout = 120_000;
const matchedSnapshotSchema = z.object({
  sourceTable: z.enum(['vehicles', 'drivers', 'job_orders']),
  legacyId: z.string(),
  targetId: z.uuid(),
  identityValue: z.string().min(1),
  targetSnapshotFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
});
const matchedSnapshotsSchema = z.array(matchedSnapshotSchema);
type MatchedSnapshot = z.infer<typeof matchedSnapshotSchema>;

export function readCommittedMatches(
  summary: Record<string, unknown>,
): MatchedSnapshot[] {
  if (!Object.hasOwn(summary, 'matchedSnapshots')) return [];
  const result = matchedSnapshotsSchema.safeParse(summary.matchedSnapshots);
  if (!result.success)
    throw new InspectionError(
      'The committed run has invalid matched-record verification data.',
      4,
    );
  return result.data;
}

export function readRehearsalTarget(
  env: NodeJS.ProcessEnv,
  target: MigrationConfig['target'],
) {
  if (env.MIGRATION_ALLOW_WRITE !== 'true')
    throw new InspectionError(
      'The rehearsal requires MIGRATION_ALLOW_WRITE=true.',
      2,
    );
  const writer = readConfig({
    ...env,
    MIGRATION_ALLOW_WRITE: 'false',
    MIGRATION_TARGET_DATABASE_URL: env.MIGRATION_REHEARSAL_DATABASE_URL,
  }).target;
  if (
    writer.database !== database ||
    target.database !== database ||
    writer.schema !== 'public' ||
    target.schema !== 'public' ||
    new URL(writer.url).host !== new URL(target.url).host ||
    new URL(writer.url).username === new URL(target.url).username
  )
    throw new InspectionError(
      'Use separate reader and writer roles on the same disposable rehearsal database.',
      2,
    );
  return writer;
}

export function readDevelopmentWriter(
  env: NodeJS.ProcessEnv,
  reader: MigrationConfig['target'],
) {
  if (env.MIGRATION_ALLOW_WRITE !== 'true')
    throw new InspectionError(
      'Development loading requires MIGRATION_ALLOW_WRITE=true.',
      2,
    );
  const writer = readConfig({
    ...env,
    MIGRATION_ALLOW_WRITE: 'false',
    MIGRATION_TARGET_DATABASE_URL: env.MIGRATION_DEVELOPMENT_DATABASE_URL,
  }).target;
  const writerUrl = new URL(writer.url);
  const readerUrl = new URL(reader.url);
  if (
    writer.database !== 'vms_dev' ||
    reader.database !== 'vms_dev' ||
    writer.schema !== 'public' ||
    reader.schema !== 'public' ||
    writerUrl.host !== readerUrl.host ||
    decodeURIComponent(writerUrl.username) ===
      decodeURIComponent(readerUrl.username) ||
    decodeURIComponent(writerUrl.username) !== 'vms_dev_migration_writer'
  )
    throw new InspectionError(
      'Use the dedicated vms_dev_migration_writer and a separate reader on the same local vms_dev/public target.',
      2,
    );
  return writer;
}

function inside(root: string, path: string): boolean {
  const location = relative(root, path);
  return (
    Boolean(location) &&
    !isAbsolute(location) &&
    location !== '..' &&
    !location.startsWith(`..${sep}`)
  );
}

async function privateDirectory(path: string) {
  await mkdir(path, { recursive: true, mode: 0o700 });
  const actual = await realpath(path);
  if (
    relative(path, actual) ||
    (process.platform !== 'win32' && (await stat(actual)).mode & 0o077)
  )
    throw new InspectionError(
      'A rehearsal directory redirects or lacks private permissions.',
      2,
    );
  return actual;
}

async function exists(path: string) {
  return lstat(path).catch((error: unknown) => {
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === 'ENOENT'
    )
      return null;
    throw error;
  });
}

async function checkedBytes(path: string, file: Document) {
  const metadata = await lstat(path);
  if (
    !metadata.isFile() ||
    metadata.size !== file.data.sizeBytes ||
    relative(path, await realpath(path))
  )
    throw new InspectionError(
      `Attachment path or size changed for ${file.key}.`,
      1,
    );
  const bytes = await readFile(path);
  if (
    bytes.length !== file.data.sizeBytes ||
    createHash('sha256').update(bytes).digest('hex') !== file.checksum
  )
    throw new InspectionError(
      `Attachment checksum changed for ${file.key}.`,
      1,
    );
  return bytes;
}

async function prepareFiles(input: {
  workspace: string;
  uploadPath: string;
  fingerprint: string;
  digest: string;
  documents: Document[];
  developmentUploads?: string;
}) {
  const { fingerprint, digest, documents } = input;
  const workspace = await realpath(input.workspace);
  const source = await realpath(resolve(workspace, input.uploadPath));
  const target =
    input.developmentUploads ?? join(workspace, 'rehearsal-uploads');
  const stage = join(
    workspace,
    `${input.developmentUploads ? 'development' : 'rehearsal'}-${fingerprint}`,
  );
  if (
    inside(source, target) ||
    inside(target, source) ||
    source === target ||
    inside(source, stage) ||
    inside(stage, source) ||
    stage === source
  )
    throw new InspectionError(
      'Rehearsal files must use a directory separate from the source uploads.',
      2,
    );
  if (input.developmentUploads) {
    if (
      relative(target, await realpath(target)) ||
      !(await lstat(target)).isDirectory()
    )
      throw new InspectionError(
        'The approved development upload directory changed.',
        2,
      );
  } else {
    await privateDirectory(target);
  }
  await privateDirectory(stage);
  if ((await stat(target)).dev !== (await stat(stage)).dev)
    throw new InspectionError(
      'Staging and destination uploads must share a filesystem.',
      2,
    );
  const journal = join(stage, 'file-manifest.json');
  const expected = JSON.stringify(
    {
      fingerprint,
      digest,
      files: documents.map(({ data, checksum }) => ({
        id: data.id,
        key: data.storageKey,
        checksum,
      })),
    },
    null,
    2,
  );
  if (await exists(journal)) {
    if (
      relative(journal, await realpath(journal)) ||
      (await readFile(journal, 'utf8')) !== expected
    )
      throw new InspectionError(
        'The existing rehearsal file manifest differs from the current input.',
        4,
      );
  } else {
    await writeFile(journal, expected, {
      flag: 'wx',
      flush: true,
      mode: 0o600,
    });
  }
  const categories = [...new Set(documents.map(({ data }) => data.category))];
  for (const category of categories) {
    const destination = join(target, category);
    if (input.developmentUploads && (await exists(destination))) {
      if (
        relative(destination, await realpath(destination)) ||
        !(await lstat(destination)).isDirectory()
      )
        throw new InspectionError(
          'A development upload category redirects or is not a directory.',
          2,
        );
    } else {
      await privateDirectory(destination);
    }
    await privateDirectory(join(stage, category));
  }
  for (const file of documents) {
    if (!inside(source, file.sourcePath))
      throw new InspectionError(
        `Attachment escaped its source root for ${file.key}.`,
        1,
      );
    const bytes = await checkedBytes(file.sourcePath, file);
    const staged = join(stage, file.data.storageKey);
    if (await exists(staged)) await checkedBytes(staged, file);
    else
      await writeFile(staged, bytes, { flag: 'wx', flush: true, mode: 0o600 });
  }
  return { target, stage };
}

async function publishFiles(
  locations: { target: string; stage: string },
  documents: Document[],
) {
  for (const file of documents) {
    const { storageKey } = file.data;
    const staged = join(locations.stage, storageKey);
    const destination = join(locations.target, storageKey);
    for (const path of [dirname(staged), dirname(destination)])
      if (relative(path, await realpath(path)))
        throw new InspectionError(
          'A rehearsal attachment directory was redirected.',
          4,
        );
    const stagedStat = await stat(staged, { bigint: true });
    const published = await lstat(destination, { bigint: true }).catch(
      (error: unknown) => {
        if (
          error &&
          typeof error === 'object' &&
          'code' in error &&
          error.code === 'ENOENT'
        )
          return null;
        throw error;
      },
    );
    if (!published) await link(staged, destination);
    else if (
      !published.isFile() ||
      !published.ino ||
      published.ino !== stagedStat.ino ||
      published.dev !== stagedStat.dev
    )
      throw new InspectionError(
        `Refusing to overwrite an existing attachment for ${file.key}.`,
        4,
      );
    await checkedBytes(destination, file);
  }
}

async function lockDestination(tx: Tx, expected: 'vms_dev' | typeof database) {
  const [state] = await tx.$queryRaw<
    { name: string; schema: string; role: string; locked: boolean }[]
  >`
    SELECT current_database() AS name, current_schema() AS schema, current_user AS role,
      pg_try_advisory_xact_lock(${lock}::bigint) AS locked
  `;
  if (
    state.name !== expected ||
    state.schema !== 'public' ||
    (expected === 'vms_dev' && state.role !== 'vms_dev_migration_writer')
  )
    throw new InspectionError('Unexpected migration database identity.', 2);
  if (!state.locked)
    throw new InspectionError('Another rehearsal has the database lock.', 4);
}

async function assertMatchesUnchanged(
  tx: Tx,
  matches: {
    sourceTable: string;
    targetId: string;
    targetSnapshotFingerprint?: string;
    identityValue?: string;
  }[],
) {
  await Promise.all(
    matches.map(async (match) => {
      const target =
        match.sourceTable === 'vehicles'
          ? await tx.vehicle.findUnique({
              where: { id: match.targetId },
              select: {
                id: true,
                plateKey: true,
                ownership: true,
                brand: true,
                model: true,
                hasTopLoad: true,
                updatedAt: true,
              },
            })
          : match.sourceTable === 'drivers'
            ? await tx.driver.findUnique({
                where: { id: match.targetId },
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
              })
            : await tx.jobOrder.findUnique({
                where: { id: match.targetId },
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
              });
      if (
        !target ||
        !match.targetSnapshotFingerprint ||
        fingerprintPlanValue(target) !== match.targetSnapshotFingerprint
      )
        throw new InspectionError(
          'A matched destination record changed after planning.',
          1,
        );
      const currentIdentity =
        'plateKey' in target
          ? target.plateKey
          : 'licenseKey' in target
            ? target.licenseKey
            : target.number;
      if (!match.identityValue || currentIdentity !== match.identityValue)
        throw new InspectionError(
          'A matched destination identity changed after planning.',
          1,
        );
    }),
  );
}

async function assertCommittedMatchMappings(
  tx: Tx,
  approved: string,
  matches: MatchedSnapshot[],
) {
  if (!matches.length) return;
  const keys = matches.map(
    ({ sourceTable, legacyId }) => `${sourceTable}:${legacyId}`,
  );
  const rows = await tx.$queryRaw<
    { source_key: string; target_id: string; disposition: string }[]
  >`
    SELECT source_key, target_id::text AS target_id, disposition
    FROM vms_migration.id_map
    WHERE plan_fingerprint = ${approved} AND source_key IN (${Prisma.join(keys)})`;
  for (const match of matches) {
    const key = `${match.sourceTable}:${match.legacyId}`;
    if (
      !rows.some(
        (row) =>
          row.source_key === key &&
          row.target_id === match.targetId &&
          row.disposition === 'MATCHED',
      )
    )
      throw new InspectionError(
        'A committed natural-key mapping changed after import.',
        4,
      );
  }
}

async function readEffectCount(tx: Tx, development: boolean): Promise<bigint> {
  const [effects] = development
    ? await tx.$queryRaw<{ count: bigint }[]>`
        SELECT (SELECT count(*) FROM job_order_events) + (SELECT count(*) FROM stock_movements) AS count`
    : await tx.$queryRaw<{ count: bigint }[]>`
        SELECT (SELECT count(*) FROM job_order_events) + (SELECT count(*) FROM stock_movements) +
          (SELECT count(*) FROM sessions) + (SELECT count(*) FROM audit_logs) AS count`;
  return effects.count;
}

async function prepareTracking(tx: Tx) {
  await tx.$executeRaw`CREATE SCHEMA IF NOT EXISTS vms_migration`;
  await tx.$executeRaw`CREATE TABLE IF NOT EXISTS vms_migration.runs (
    plan_fingerprint text PRIMARY KEY,
    input_digest text NOT NULL,
    committed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    summary jsonb NOT NULL
  )`;
  await tx.$executeRaw`CREATE TABLE IF NOT EXISTS vms_migration.id_map (
    source_system text NOT NULL DEFAULT 'vms-legacy-mariadb',
    source_key text NOT NULL,
    target_model text,
    target_id uuid,
    plan_fingerprint text NOT NULL REFERENCES vms_migration.runs(plan_fingerprint),
    disposition text NOT NULL CHECK (disposition IN ('CREATED', 'MATCHED', 'DEFERRED_BY_SCOPE')),
    PRIMARY KEY (source_system, source_key),
    CHECK ((target_id IS NULL) = (disposition = 'DEFERRED_BY_SCOPE'))
  )`;
}

async function resolveLookups(tx: Tx, payload: Payload, allowCreate: boolean) {
  const remap = new Map<string, string>();
  const inserts: Payload['lookups'] = [];
  const existing = await tx.lookupValue.findMany({
    select: { id: true, type: true, nameKey: true, isActive: true },
  });
  for (const lookup of payload.lookups) {
    const candidate = existing.find(
      (row) => row.type === lookup.type && row.nameKey === lookup.nameKey,
    );
    if (candidate?.isActive === false)
      throw new InspectionError(
        `An inactive ${lookup.type} lookup requires review.`,
        1,
      );
    if (candidate) remap.set(String(lookup.id), candidate.id);
    else inserts.push(lookup);
  }
  if (!allowCreate && inserts.length)
    throw new InspectionError('A committed lookup is missing.', 4);
  if (inserts.length) await tx.lookupValue.createMany({ data: inserts });
  const id = (value: string | null | undefined) =>
    (value && remap.get(value)) || value;
  return {
    vehicles: payload.vehicles.map((row) => ({
      ...row,
      companyId: id(row.companyId),
      categoryId: id(row.categoryId),
      partnerId: id(row.partnerId),
    })),
    drivers: payload.drivers.map((row) => ({
      ...row,
      partnerId: id(row.partnerId),
    })),
    lookups: payload.lookups.map((row) => ({
      ...row,
      id: id(row.id),
      matched: remap.has(String(row.id)) && id(row.id) !== row.id,
    })),
  };
}

async function insertRecords(
  tx: Tx,
  payload: Payload,
  mappings: Awaited<ReturnType<typeof resolveLookups>>,
  plan: Plan,
) {
  if (plan.target.status !== 'CHECKED')
    throw new InspectionError('The rehearsal counters were not checked.', 1);
  await Promise.all(
    plan.target.counters.map(async (counter) => {
      const [current, highest] = await Promise.all([
        tx.documentCounter.findUnique({
          where: { type_year: { type: 'JOB_ORDER', year: counter.year } },
        }),
        tx.jobOrder.aggregate({
          where: { numberYear: counter.year },
          _max: { numberSeq: true },
        }),
      ]);
      if (
        (current?.lastValue ?? 0) !== counter.current ||
        (highest._max.numberSeq ?? 0) !== counter.highestExisting
      )
        throw new InspectionError(
          'A job order counter or sequence maximum changed after planning.',
          1,
        );
    }),
  );
  const createKeys = new Set(
    plan.dispositions
      .filter(({ disposition }) => disposition === 'CREATE_CANDIDATE')
      .map(({ sourceTable, legacyId }) => `${sourceTable}:${legacyId}`),
  );
  const createTargetIds = new Set(
    [...payload.businessIds].flatMap(([key, targetId]) =>
      createKeys.has(key) ? [targetId] : [],
    ),
  );
  const createIds = <T extends { id?: string }>(rows: T[]): T[] =>
    rows.filter((row) => Boolean(row.id && createTargetIds.has(row.id)));
  await tx.user.createMany({ data: payload.users });
  await tx.mechanic.createMany({ data: payload.mechanics });
  await tx.file.createMany({ data: payload.documents.map(({ data }) => data) });
  const drivers = createIds(mappings.drivers);
  await tx.driver.createMany({
    data: drivers.map(
      ({ licenseFrontFileId: _front, licenseBackFileId: _back, ...driver }) =>
        driver,
    ),
  });
  // BR-41: the legacy expiry and images become each driver's first license entry.
  await tx.driverLicense.createMany({
    data: drivers.map((driver) => ({
      driverId: driver.id,
      expiresOn: driver.licenseExpiresOn,
      frontFileId: driver.licenseFrontFileId,
      backFileId: driver.licenseBackFileId,
      createdAt: driver.createdAt,
    })),
  });
  await tx.vehicle.createMany({ data: createIds(mappings.vehicles) });
  await tx.compliancePeriod.createMany({
    data: createIds(payload.compliance),
  });
  await tx.jobOrder.createMany({ data: createIds(payload.orders) });
  await tx.jobOrderMaterial.createMany({
    data: createIds(payload.materials),
  });
  await tx.jobOrderReceipt.createMany({ data: createIds(payload.receipts) });
  for (const counter of plan.target.counters) {
    const current = await tx.documentCounter.findUnique({
      where: { type_year: { type: 'JOB_ORDER', year: counter.year } },
    });
    if ((current?.lastValue ?? 0) !== counter.current)
      throw new InspectionError(
        'A job order counter changed after planning.',
        1,
      );
    await tx.documentCounter.upsert({
      where: { type_year: { type: 'JOB_ORDER', year: counter.year } },
      create: {
        type: 'JOB_ORDER',
        year: counter.year,
        lastValue: counter.proposedFloor,
      },
      update: { lastValue: counter.proposedFloor },
    });
  }
}

/** Drivers with their first license entry's images, the shape the mapping expects (BR-41). */
async function findDriversWithFirstLicense(tx: Tx) {
  const drivers = await tx.driver.findMany({
    include: {
      licenses: {
        orderBy: { createdAt: 'asc' },
        take: 1,
        select: { expiresOn: true, frontFileId: true, backFileId: true },
      },
    },
  });
  return drivers.map(({ licenses, ...driver }) => ({
    ...driver,
    licenseFrontFileId: licenses.at(0)?.frontFileId,
    licenseBackFileId: licenses.at(0)?.backFileId,
  }));
}

function checkRows(
  model: string,
  expected: object[],
  actual: { id: string }[],
  allowAdditional = false,
  preserveIds = new Set<string>(),
) {
  if (!allowAdditional && actual.length !== expected.length)
    throw new InspectionError(
      `Reconciliation found an unexpected ${model} count.`,
      4,
    );
  const rows = new Map(actual.map((row) => [row.id, row]));
  for (const item of expected) {
    const values = Object.entries(item) as [string, unknown][];
    const id = values.find(([key]) => key === 'id')?.[1];
    const stored = rows.get(String(id)) as Record<string, unknown> | undefined;
    if (!stored)
      throw new InspectionError(
        `Reconciliation found a missing ${model} row.`,
        4,
      );
    if (preserveIds.has(String(id))) continue;
    for (const [key, value] of values) {
      const observed = stored[key];
      if (key === 'passwordHash' || value === undefined) continue;
      const equal =
        Prisma.Decimal.isDecimal(observed) && typeof value === 'string'
          ? observed.equals(value)
          : JSON.stringify(observed) === JSON.stringify(value);
      if (!equal)
        throw new InspectionError(
          `Reconciliation found a ${model} mismatch in ${key}.`,
          4,
        );
    }
  }
}

async function reconcile(
  tx: Tx,
  payload: Payload,
  mapping: Awaited<ReturnType<typeof resolveLookups>>,
  matched: { sourceTable: string; legacyId: string; targetId: string }[],
  development: boolean,
  effectBaseline?: bigint,
) {
  const [
    vehicles,
    drivers,
    compliance,
    orders,
    materials,
    receipts,
    files,
    mechanics,
    users,
  ] = await Promise.all([
    tx.vehicle.findMany(),
    findDriversWithFirstLicense(tx),
    tx.compliancePeriod.findMany(),
    tx.jobOrder.findMany(),
    tx.jobOrderMaterial.findMany(),
    tx.jobOrderReceipt.findMany(),
    tx.file.findMany(),
    tx.mechanic.findMany(),
    tx.user.findMany({
      select: {
        id: true,
        username: true,
        firstName: true,
        middleName: true,
        lastName: true,
        role: true,
        isActive: true,
        canApproveJobOrders: true,
      },
    }),
  ]);
  const matchedIds = (sourceTable: string) =>
    new Set(
      matched
        .filter((match) => match.sourceTable === sourceTable)
        .map(({ targetId }) => targetId),
    );
  const matchedOrderIds = matchedIds('job_orders');
  checkRows(
    'vehicle',
    mapping.vehicles,
    vehicles,
    true,
    matchedIds('vehicles'),
  );
  checkRows('driver', mapping.drivers, drivers, true, matchedIds('drivers'));
  checkRows('compliance period', payload.compliance, compliance, true);
  checkRows('job order', payload.orders, orders, true, matchedOrderIds);
  checkRows('material', payload.materials, materials, true);
  checkRows('receipt', payload.receipts, receipts, true);
  checkRows(
    'file',
    payload.documents.map(({ data }) => data),
    files,
    true,
  );
  checkRows('mechanic', payload.mechanics, mechanics, true);
  checkRows(
    'historical actor',
    payload.users.map((user) => ({ ...user, canApproveJobOrders: false })),
    users,
    true,
  );
  const orderIds = new Set(
    payload.orders
      .filter((order) => !order.id || !matchedOrderIds.has(order.id))
      .map(({ id }) => id)
      .filter((id): id is string => Boolean(id)),
  );
  const terms = orders.filter(({ id }) => orderIds.has(id));
  for (const order of terms) {
    const materialCost = materials
      .filter(({ jobOrderId }) => jobOrderId === order.id)
      .reduce(
        (sum, material) => sum.plus(material.lineTotal),
        new Prisma.Decimal(0),
      );
    if (
      !materialCost.eq(order.materialsCost) ||
      !order.materialsCost.plus(order.otherCost).eq(order.totalCost)
    )
      throw new InspectionError(
        'A stored job order failed exact-decimal reconciliation.',
        4,
      );
  }
  const totals = {
    materials: terms
      .reduce((sum, row) => sum.plus(row.materialsCost), new Prisma.Decimal(0))
      .toFixed(2),
    other: terms
      .reduce((sum, row) => sum.plus(row.otherCost), new Prisma.Decimal(0))
      .toFixed(2),
    total: terms
      .reduce((sum, row) => sum.plus(row.totalCost), new Prisma.Decimal(0))
      .toFixed(2),
  };
  if (
    effectBaseline !== undefined &&
    (await readEffectCount(tx, development)) !== effectBaseline
  )
    throw new InspectionError(
      'The import created unexpected workflow, stock, session, or audit records.',
      4,
    );
  for (const year of [...new Set(terms.map(({ numberYear }) => numberYear))]) {
    const counter = await tx.documentCounter.findUnique({
      where: { type_year: { type: 'JOB_ORDER', year } },
    });
    if (
      !counter ||
      counter.lastValue <
        Math.max(
          ...terms
            .filter((row) => row.numberYear === year)
            .map((row) => row.numberSeq),
        )
    )
      throw new InspectionError(
        'The job order counter failed reconciliation.',
        4,
      );
  }
  return totals;
}

export async function rehearse(input: {
  config: { workspace: string; uploadRoot: string };
  target: MigrationConfig['target'];
  plan: Plan;
  approved: string;
  mode: 'execute' | 'verify' | 'dry-run';
  mapping: Omit<Parameters<typeof mapRehearsal>[0], 'disabledPasswordHash'>;
  developmentUploads?: string;
}) {
  const { plan, approved, mode, config } = input;
  const development = input.developmentUploads !== undefined;
  const digest = fingerprintPlanValue({
    ...plan.fingerprints,
    target: null,
    details: input.mapping.details,
    timezone: input.mapping.timezone,
    ...(development && {
      developmentUploads: input.developmentUploads,
      attribution: 'rehearsed-inactive-actors',
    }),
  });
  let matched: MatchedSnapshot[] =
    plan.target.status === 'CHECKED'
      ? plan.target.matches
          .filter(
            (match) =>
              match.kind === 'NATURAL_KEY' &&
              plan.dispositions.some(
                (entry) =>
                  entry.sourceTable === match.sourceTable &&
                  entry.legacyId === match.legacyId &&
                  entry.disposition === 'MATCH_CANDIDATE',
              ),
          )
          .map((match) => {
            if (!match.identityValue || !match.targetSnapshotFingerprint)
              throw new InspectionError(
                'A natural-key match is missing its reviewed snapshot.',
                1,
              );
            return {
              sourceTable: match.sourceTable,
              legacyId: match.legacyId,
              targetId: match.targetId,
              identityValue: match.identityValue,
              targetSnapshotFingerprint: match.targetSnapshotFingerprint,
            };
          })
      : [];
  const disabledPasswordHash = await hash(randomBytes(32));
  let payload = mapRehearsal({
    ...input.mapping,
    disabledPasswordHash,
    targetMatches: matched,
  });
  const candidates = plan.dispositions.filter(({ disposition }) =>
    ['CREATE_CANDIDATE', 'MATCH_CANDIDATE'].includes(disposition),
  );
  const mappedCandidates =
    candidates.length === payload.businessIds.size &&
    candidates.every(({ sourceTable, legacyId }) =>
      payload.businessIds.has(`${sourceTable}:${legacyId}`),
    );
  const approvedPlan =
    !plan.blockers.length &&
    mappedCandidates &&
    plan.planFingerprint === approved &&
    plan.target.status === 'CHECKED';
  const dryRun = {
    status: 'DRY_RUN',
    planFingerprint: approved,
    business: payload.businessIds.size,
    files: payload.documents.length,
  };
  if (development && mode === 'dry-run') {
    if (!approvedPlan)
      throw new InspectionError(
        'The approved development plan is stale or blocked.',
        1,
      );
    return dryRun;
  }
  const client = createPrismaClient(input.target.url);
  try {
    return await client.$transaction(
      async (tx) => {
        if (mode === 'dry-run') await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        await lockDestination(tx, development ? 'vms_dev' : database);
        const [tracking] = await tx.$queryRaw<{ exists: boolean }[]>`
        SELECT to_regclass('vms_migration.runs') IS NOT NULL AS "exists"`;
        if (development && !tracking.exists && mode !== 'dry-run')
          throw new InspectionError(
            'The database operator must provision development migration tracking before execution.',
            2,
          );
        const committed = tracking.exists
          ? (
              await tx.$queryRaw<
                { input_digest: string; summary: Record<string, unknown> }[]
              >`
            SELECT input_digest, summary FROM vms_migration.runs WHERE plan_fingerprint = ${approved}`
            ).at(0)
          : undefined;
        if (!committed && !approvedPlan)
          throw new InspectionError(
            'The approved plan is stale or blocked.',
            1,
          );
        if (committed && committed.input_digest !== digest)
          throw new InspectionError(
            'The committed rehearsal input has changed.',
            4,
          );
        if (committed) {
          matched = readCommittedMatches(committed.summary);
          payload = mapRehearsal({
            ...input.mapping,
            disabledPasswordHash,
            targetMatches: matched,
          });
        }
        if (mode === 'verify' && !committed)
          throw new InspectionError(
            'The requested migration has no committed run.',
            4,
          );
        if (mode === 'dry-run') return dryRun;
        const locations = committed
          ? null
          : await prepareFiles({
              workspace: config.workspace,
              uploadPath: config.uploadRoot,
              fingerprint: approved,
              digest,
              documents: payload.documents,
              developmentUploads: input.developmentUploads,
            });
        let effectBaseline: bigint | undefined;
        if (!committed) {
          // Follow the application write order for overlapping transactions:
          // vehicle -> counter -> job order; job order -> file -> receipt;
          // vehicle -> file -> compliance period. This avoids waiting on a
          // table the application can only reach after a table we already hold.
          await tx.$executeRaw(REHEARSAL_TABLE_LOCK);
          effectBaseline = await readEffectCount(tx, development);
          if (!development) await prepareTracking(tx);
        }
        await assertMatchesUnchanged(tx, matched);
        const mappings = await resolveLookups(tx, payload, !committed);
        if (!committed) await insertRecords(tx, payload, mappings, plan);
        const financial = await reconcile(
          tx,
          payload,
          mappings,
          matched,
          development,
          effectBaseline,
        );
        if (committed) {
          const [result] = await tx.$queryRaw<{ count: bigint }[]>`
          SELECT count(*) FROM vms_migration.id_map WHERE plan_fingerprint = ${approved}`;
          if (result.count !== BigInt(Number(committed.summary.mappings)))
            throw new InspectionError(
              'Committed migration mappings are incomplete.',
              4,
            );
          await assertCommittedMatchMappings(tx, approved, matched);
          const target =
            input.developmentUploads ??
            join(await realpath(config.workspace), 'rehearsal-uploads');
          for (const file of payload.documents)
            await checkedBytes(join(target, file.data.storageKey), file);
          return {
            ...committed.summary,
            status: 'VERIFIED_UNCHANGED',
            financial,
          };
        }
        if (!locations)
          throw new InspectionError('The staged files are unavailable.', 4);
        await publishFiles(locations, payload.documents);
        const ids = [
          ...[...payload.businessIds].map(([key, target]) => ({
            key,
            model: key.split(':')[0],
            target,
            disposition: matched.some(
              (match) => key === `${match.sourceTable}:${match.legacyId}`,
            )
              ? 'MATCHED'
              : 'CREATED',
          })),
          ...payload.documents.map(({ key, data }) => ({
            key,
            model: 'File',
            target: data.id,
            disposition: 'CREATED',
          })),
          ...mappings.lookups.map((row) => ({
            key: `lookup:${row.type}:${row.nameKey}`,
            model: 'LookupValue',
            target: row.id,
            disposition: row.matched ? 'MATCHED' : 'CREATED',
          })),
          ...payload.users.map((row) => ({
            key: `identity:${row.username}`,
            model: 'User',
            target: row.id,
            disposition: 'CREATED',
          })),
          ...payload.mechanics.map((row) => ({
            key: `mechanic:${String(row.id)}`,
            model: 'Mechanic',
            target: row.id,
            disposition: 'CREATED',
          })),
          ...plan.dispositions
            .filter((row) => row.disposition === 'DEFERRED_BY_SCOPE')
            .map((row) => ({
              key: `${row.sourceTable}:${row.legacyId}`,
              model: null,
              target: null,
              disposition: row.disposition,
            })),
        ];
        const summary = {
          status: 'COMMITTED',
          planFingerprint: approved,
          business: payload.businessIds.size,
          deferred: plan.dispositions.filter(
            (row) => row.disposition === 'DEFERRED_BY_SCOPE',
          ).length,
          files: payload.documents.length,
          mappings: ids.length,
          financial,
          matchedSnapshots: matched,
        };
        await tx.$executeRaw`
        INSERT INTO vms_migration.runs (plan_fingerprint, input_digest, summary)
        VALUES (${approved}, ${digest}, ${JSON.stringify(summary)}::jsonb)`;
        await tx.$executeRaw`
        INSERT INTO vms_migration.id_map (source_key, target_model, target_id, plan_fingerprint, disposition)
        SELECT key, model, target, ${approved}, disposition
        FROM jsonb_to_recordset(${JSON.stringify(ids)}::jsonb) AS entry(key text, model text, target uuid, disposition text)`;
        return summary;
      },
      { timeout },
    );
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError)
      throw new InspectionError(
        `Rehearsal database operation failed (${error.code}). Inspect the disposable database and retained file manifest.`,
        3,
      );
    throw error;
  } finally {
    await client.$disconnect();
  }
}
