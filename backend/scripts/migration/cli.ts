import { randomUUID } from 'node:crypto';
import {
  lstat,
  mkdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';
import { z } from 'zod';
import { manilaDate } from '#src/compliance/compliance-status.js';
import { auditSource } from './audit.js';
import {
  InspectionError,
  readConfig,
  readDevelopmentPlanConfig,
  readSourceConfig,
  REPOSITORY_ROOT,
} from './config.js';
import { extractAuditRows } from './extract-audit.js';
import type { Anomaly } from './inventory.js';
import { inspectLegacy, withLegacySnapshot } from './legacy.js';
import { inspectTarget } from './target.js';
import type { ReviewedInputs } from './reviewed-inputs.js';
import {
  buildMigrationPlan,
  fingerprintPlanValue,
  getIdentityKeys,
  readPlanTarget,
} from './plan.js';
import {
  createResolutionTemplate,
  excludeAppliedFindings,
  fingerprintFindings,
  validateResolutions,
} from './resolutions.js';

async function openPrivateDirectory(
  workspace: string,
  name: 'reports' | 'resolutions' = 'reports',
): Promise<string> {
  const root = await realpath(REPOSITORY_ROOT);
  const actual = await realpath(workspace);
  const location = relative(root, actual);
  if (
    !isAbsolute(location) &&
    location !== '..' &&
    !location.startsWith(`..${sep}`) &&
    location !== 'migration-workspace' &&
    !location.startsWith(`migration-workspace${sep}`)
  ) {
    throw new InspectionError(
      'Choose the ignored migration-workspace or a workspace outside the repository.',
      2,
    );
  }
  const directory = join(actual, name);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  if (relative(directory, await realpath(directory)) !== '') {
    throw new InspectionError(
      'The artifact directory must not redirect outside its configured path.',
      2,
    );
  }
  if (
    process.platform !== 'win32' &&
    ((await stat(directory)).mode & 0o077) !== 0
  ) {
    throw new InspectionError(
      'Restrict the migration artifact directory to the current user.',
      2,
    );
  }
  return directory;
}

async function writeReport(
  directory: string,
  name: string,
  content: string,
): Promise<void> {
  const pending = join(directory, `${randomUUID()}.tmp`);
  await writeFile(pending, content, {
    encoding: 'utf8',
    flag: 'wx',
    mode: 0o600,
  });
  try {
    await rename(pending, join(directory, name));
  } finally {
    await rm(pending, { force: true });
  }
}

function summarizeAnomalies(
  anomalies: Anomaly[],
  inspectedAt: string,
  command: 'inspect' | 'audit',
): string {
  const counts = new Map<string, number>();
  for (const { code } of anomalies)
    counts.set(code, (counts.get(code) ?? 0) + 1);
  return [
    command === 'audit'
      ? '# Source audit findings'
      : '# Initial inspection anomalies',
    '',
    `Inspection time ${inspectedAt}`,
    '',
    `${String(anomalies.length)} findings, including ${String(anomalies.filter((item) => item.blocking).length)} potential import blockers.`,
    '',
    ...[...counts]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([code, count]) => `- ${code} — ${String(count)}`),
    '',
    command === 'audit'
      ? 'The audit covers source data and attachment references. File contents and destination matching are separate checks.'
      : 'Inspection covers attachment references and selected source and target checks. Full validation is a later milestone.',
    '',
  ].join('\n');
}

async function writeFindings(
  directory: string,
  findings: {
    inspectedAt: string;
    anomalies: Anomaly[];
    command: 'inspect' | 'audit';
  },
): Promise<void> {
  await writeReport(
    directory,
    'anomalies.json',
    `${JSON.stringify(findings, null, 2)}\n`,
  );
  await writeReport(
    directory,
    'anomaly-summary.md',
    summarizeAnomalies(
      findings.anomalies,
      findings.inspectedAt,
      findings.command,
    ),
  );
}

const REPLACED_INSPECTION_CODES = new Set([
  'LICENSE_ISSUE_DATE_INVALID',
  'LICENSE_EXPIRY_DATE_INVALID',
  'LICENSE_DATE_ORDER',
]);

async function getSourceAudit(
  config: ReturnType<typeof readSourceConfig>,
  asOf: string,
  mode: 'audit' | 'resolve' | ReviewedInputs,
  forRehearsal = false,
) {
  return withLegacySnapshot(config.legacy, async (read, source) => {
    const rawRows = await extractAuditRows(read, source.inventory);
    const planning =
      typeof mode === 'object'
        ? await (
            await import('./reviewed-inputs.js')
          ).readReviewedSource(mode, read, {
            rows: rawRows,
            inventory: source.inventory,
          })
        : null;
    const rows = planning?.rows ?? rawRows;
    const { anomalies: auditAnomalies, ...details } = auditSource(rows, asOf);
    const anomalies = [
      ...source.anomalies.filter(
        ({ code, sourceTable, legacyId }) =>
          !REPLACED_INSPECTION_CODES.has(code) &&
          !(
            code === 'COMPANY_CATEGORY_MISSING' &&
            sourceTable === 'vehicles' &&
            planning?.vehicleCategories.has(legacyId)
          ) &&
          !(
            code === 'COMPANY_DETAILS_MISSING' &&
            sourceTable === 'vehicles' &&
            planning?.restoredCompanies.has(legacyId)
          ) &&
          !planning?.deferred.has(`${sourceTable}:${legacyId}`),
      ),
      ...auditAnomalies.filter(
        ({ code, sourceTable, legacyId }) =>
          planning?.reviewedStatuses.get(`${sourceTable}:${legacyId}`) !== code,
      ),
    ];
    return {
      details: {
        ...details,
        database: source.catalog.identity,
        inventory: planning?.inventory ?? source.inventory,
        totals: source.totals,
        attachmentReferences: source.attachments,
        deferredDisposition: 'DEFERRED_BY_SCOPE',
      },
      anomalies,
      rows,
      planning,
      supplements: forRehearsal
        ? await (
            await import('./rehearsal-mapping.js')
          ).extractRehearsalDetails(read, rows)
        : undefined,
      fingerprints:
        mode !== 'audit'
          ? await fingerprintFindings(read, anomalies)
          : new Map<string, string>(),
    };
  });
}

async function audit(asOf: string): Promise<void> {
  const config = readSourceConfig(process.env);
  const directory = await openPrivateDirectory(config.workspace);
  const result = await getSourceAudit(config, asOf, 'audit');
  const inspectedAt = new Date().toISOString();
  const blockingCount = result.anomalies.filter(
    ({ blocking }) => blocking,
  ).length;
  await writeFindings(directory, {
    inspectedAt,
    command: 'audit',
    anomalies: result.anomalies,
  });
  await writeReport(
    directory,
    'audit.json',
    `${JSON.stringify({ inspectedAt, ...result.details, blockingCount }, null, 2)}\n`,
  );
  console.log(
    `Source audit found ${String(result.anomalies.length)} findings, including ${String(blockingCount)} blockers. Reports saved under the migration workspace.`,
  );
  if (blockingCount) process.exitCode = 1;
}

async function readPrivateJson(
  directory: string,
  name:
    | 'resolutions.json'
    | 'compliance-date-corrections.json'
    | 'compliance-deferrals.json'
    | 'driver-deferrals.json'
    | 'reviewed-driver-and-vehicle-fields.json'
    | 'second-pass-decisions.json',
  fallback?: unknown,
): Promise<unknown> {
  const path = join(directory, name);
  try {
    const metadata = await lstat(path);
    if (
      !metadata.isFile() ||
      metadata.isSymbolicLink() ||
      metadata.size > 2 * 1024 * 1024 ||
      (process.platform !== 'win32' && (metadata.mode & 0o077) !== 0)
    ) {
      throw new InspectionError(
        `Use a private regular ${name} file under the resolutions directory.`,
        2,
      );
    }
    const raw = await readFile(path, 'utf8');
    try {
      const json: unknown = JSON.parse(raw.replace(/^\uFEFF/, ''));
      return json;
    } catch {
      return null;
    }
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === 'ENOENT'
    )
      return fallback;
    throw error;
  }
}

async function loadReviewedInputs(directory: string): Promise<ReviewedInputs> {
  const [
    { parseReviewedInputs },
    corrections,
    deferrals,
    complianceDeferrals,
    reviewedFields,
    secondPass,
  ] = await Promise.all([
    import('./reviewed-inputs.js'),
    readPrivateJson(directory, 'compliance-date-corrections.json'),
    readPrivateJson(directory, 'driver-deferrals.json'),
    readPrivateJson(directory, 'compliance-deferrals.json'),
    readPrivateJson(directory, 'reviewed-driver-and-vehicle-fields.json'),
    readPrivateJson(directory, 'second-pass-decisions.json'),
  ]);
  return parseReviewedInputs(
    corrections,
    deferrals,
    complianceDeferrals,
    reviewedFields,
    secondPass,
  );
}

async function resolveFindings(asOf: string): Promise<void> {
  const config = readSourceConfig(process.env);
  const reports = await openPrivateDirectory(config.workspace);
  const resolutions = await openPrivateDirectory(
    config.workspace,
    'resolutions',
  );
  const { anomalies, fingerprints } = await getSourceAudit(
    config,
    asOf,
    'resolve',
  );
  const template = createResolutionTemplate(anomalies, fingerprints);
  const result = validateResolutions(
    template,
    await readPrivateJson(resolutions, 'resolutions.json', template),
  );
  await writeReport(
    reports,
    'resolutions-template.json',
    `${JSON.stringify(template, null, 2)}\n`,
  );
  await writeReport(
    reports,
    'resolution-validation.json',
    `${JSON.stringify({ inspectedAt: new Date().toISOString(), asOf, ...result }, null, 2)}\n`,
  );
  console.log(
    `Resolution intake checked ${String(template.resolutions.length)} findings. ${String(result.accepted)} approvals accepted for plan review, ${String(result.pending)} pending, ${String(result.issues.length)} input issues.`,
  );
  if (result.pending || result.issues.length) process.exitCode = 1;
}

function isNotFound(error: unknown): boolean {
  return Boolean(
    error &&
    typeof error === 'object' &&
    'code' in error &&
    error.code === 'ENOENT',
  );
}

async function preparePlan(
  asOf: string,
  mode: 'plan' | 'rehearsal' | 'development' = 'plan',
) {
  const { auditFiles } = await import('./audit-files.js');
  const { checkReviewedChecksums } = await import('./reviewed-inputs.js');
  const env =
    mode === 'rehearsal' ||
    (mode === 'development' && process.env.MIGRATION_ALLOW_WRITE === 'true')
      ? { ...process.env, MIGRATION_ALLOW_WRITE: 'false' }
      : process.env;
  const development =
    mode === 'development' ? readDevelopmentPlanConfig(env) : null;
  const config = development ?? readSourceConfig(env);
  const targetConfig =
    development?.target ??
    (env.MIGRATION_TARGET_DATABASE_URL === undefined
      ? null
      : readConfig(env).target);
  let developmentDestination;
  if (development) {
    const uploadDirectory = development.developmentUploadRoot;
    const uploadMetadata = await lstat(uploadDirectory).catch(
      (error: unknown) => {
        if (isNotFound(error))
          throw new InspectionError(
            'The development upload directory must already exist.',
            2,
          );
        throw error;
      },
    );
    const actualUploads = await realpath(uploadDirectory);
    const workspace = await realpath(config.workspace);
    const inside = (parent: string, child: string) => {
      const path = relative(parent, child);
      return !isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`);
    };
    if (
      !uploadMetadata.isDirectory() ||
      relative(uploadDirectory, actualUploads) ||
      inside(workspace, actualUploads) ||
      inside(actualUploads, workspace)
    )
      throw new InspectionError(
        'Use a real development upload directory separate from the private migration workspace.',
        2,
      );
    developmentDestination = {
      authority: new URL(development.target.url).host,
      database: development.target.database,
      schema: development.target.schema,
      uploadRoot: actualUploads,
      timezone: development.timezone,
      reader: decodeURIComponent(new URL(development.target.url).username),
    };
  }
  const reports = await openPrivateDirectory(config.workspace);
  const resolutions = await openPrivateDirectory(
    config.workspace,
    'resolutions',
  );
  const reviewedInputs = await loadReviewedInputs(resolutions);
  const { anomalies, fingerprints, rows, details, planning, supplements } =
    await getSourceAudit(config, asOf, reviewedInputs, mode !== 'plan');
  if (!planning)
    throw new InspectionError('The source plan inputs were unavailable.');
  const template = createResolutionTemplate(anomalies, fingerprints);
  const inputResolutions = await readPrivateJson(
    resolutions,
    'resolutions.json',
    template,
  );
  const files = await auditFiles(
    config.workspace,
    config.uploadRoot,
    planning.references,
    mode !== 'plan',
  ).catch((error: unknown) => {
    if (isNotFound(error)) return null;
    throw error;
  });
  const target = targetConfig
    ? await readPlanTarget(
        targetConfig,
        getIdentityKeys(rows),
        rows,
        details.jobOrders.highestSequenceByYear,
        mode === 'development',
      )
    : { status: 'NOT_CONFIGURED' as const };
  const checkedFiles = files
    ? checkReviewedChecksums(files, planning.corrections)
    : null;
  const resolutionReview = validateResolutions(
    template,
    inputResolutions,
    checkedFiles?.entries ?? null,
  );
  const plan = buildMigrationPlan({
    sourceFingerprint: fingerprintPlanValue(planning.rawSource),
    configurationFingerprint: fingerprintPlanValue({
      ...(developmentDestination && { developmentDestination, supplements }),
      workspace: config.workspace,
      uploads: config.uploadRoot,
      legacyHost: config.legacy.host,
      legacyPort: config.legacy.port,
      legacyDatabase: config.legacy.database,
      target: targetConfig
        ? {
            authority: new URL(targetConfig.url).host,
            database: targetConfig.database,
            schema: targetConfig.schema,
          }
        : null,
    }),
    resolutionFingerprint: fingerprintPlanValue({
      inputResolutions,
      reviewedInputs,
    }),
    inventory: details.inventory,
    rows,
    metrics: {
      asOf,
      jobOrders: details.jobOrders,
      supporting: details.supporting,
      financial: details.financial,
    },
    anomalies: excludeAppliedFindings(anomalies, resolutionReview),
    resolutions: resolutionReview,
    files: checkedFiles,
    target,
    scopeDecisions: planning.summary,
  });
  return {
    plan,
    reports,
    config,
    targetConfig,
    rows,
    supplements,
    checkedFiles,
    inputResolutions,
    rawSource: mode !== 'plan' ? planning.rawSource : undefined,
    developmentDestination,
  };
}

async function createDevelopmentPlan(asOf: string): Promise<void> {
  readDevelopmentPlanConfig(process.env);
  const { reports, plan, developmentDestination } = await preparePlan(
    asOf,
    'development',
  );
  await writeReport(
    reports,
    'development-plan.json',
    `${JSON.stringify({ destination: developmentDestination, plan }, null, 2)}\n`,
  );
  console.log(
    `Development plan ${plan.status}. Fingerprint ${plan.planFingerprint}. Review the private development-plan.json.`,
  );
  if (plan.blockers.length) process.exitCode = 1;
}

async function createPlan(asOf: string): Promise<void> {
  const { reports, plan } = await preparePlan(asOf);
  await writeReport(
    reports,
    'migration-plan.json',
    `${JSON.stringify(plan, null, 2)}\n`,
  );
  console.log(
    `Migration plan ${plan.status}. ${String(plan.dispositions.length)} records accounted for. Fingerprint ${plan.planFingerprint}.`,
  );
  if (plan.blockers.length) process.exitCode = 1;
}

async function runRehearsal(
  args: string[],
  development = false,
): Promise<void> {
  const [modeFlag, approvalFlag, approved, dateFlag, asOf] = args;
  const command = development ? 'development-load' : 'rehearsal';
  const mode =
    modeFlag === '--execute'
      ? 'execute'
      : modeFlag === '--dry-run'
        ? 'dry-run'
        : modeFlag === '--verify'
          ? 'verify'
          : null;
  if (
    !mode ||
    args.length !== (development && mode !== 'dry-run' ? 6 : 5) ||
    (development &&
      mode !== 'dry-run' &&
      args[5] !== '--approve-rehearsed-attribution') ||
    approvalFlag !== '--approve-plan' ||
    !/^[a-f0-9]{64}$/.test(approved) ||
    dateFlag !== '--as-of' ||
    !z.iso.date().safeParse(asOf).success
  )
    throw new InspectionError(
      `Use ${command} --dry-run|--execute|--verify --approve-plan FINGERPRINT --as-of YYYY-MM-DD. Development execute and verify require --approve-rehearsed-attribution.`,
      2,
    );
  const timezone = process.env.LEGACY_TIMEZONE;
  if (!timezone)
    throw new InspectionError(
      'Set LEGACY_TIMEZONE explicitly for the rehearsal.',
      2,
    );
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone });
  } catch {
    throw new InspectionError(
      'LEGACY_TIMEZONE must be a valid IANA time zone.',
      2,
    );
  }
  const { readDevelopmentWriter, readRehearsalTarget, rehearse } =
    await import('./rehearsal.js');
  const reader = readConfig({
    ...process.env,
    MIGRATION_ALLOW_WRITE: 'false',
  }).target;
  const target = development
    ? mode === 'dry-run'
      ? readDevelopmentPlanConfig(process.env).target
      : readDevelopmentWriter(process.env, reader)
    : readRehearsalTarget(process.env, reader);
  const {
    config,
    plan,
    reports,
    rows,
    supplements,
    checkedFiles,
    inputResolutions,
    rawSource,
    developmentDestination,
  } = await preparePlan(asOf, development ? 'development' : 'rehearsal');
  if (development && !developmentDestination)
    throw new InspectionError('Development upload settings are missing.', 2);
  if (
    !supplements ||
    !checkedFiles ||
    checkedFiles.entries.some((item) => item.status !== 'VERIFIED')
  )
    throw new InspectionError(
      'Full source and attachment checks are required for a rehearsal.',
      1,
    );
  const result = await rehearse({
    config,
    target,
    plan,
    approved,
    mode,
    developmentUploads: developmentDestination?.uploadRoot,
    mapping: {
      rows,
      timezone,
      resolutions: inputResolutions,
      details: supplements,
      files: checkedFiles.entries,
      decisions: plan.scopeDecisions?.secondPassDecisions,
    },
  });
  if (mode !== 'dry-run') {
    await writeReport(
      reports,
      `${command}-source-${approved}.json`,
      `${JSON.stringify({ planFingerprint: approved, rawSource, supplementalFields: supplements }, null, 2)}\n`,
    );
  }
  const report =
    mode === 'execute' && result.status === 'COMMITTED'
      ? `${command}-reconciliation.json`
      : mode === 'dry-run'
        ? `${command}-dry-run.json`
        : `${command}-verification.json`;
  await writeReport(reports, report, `${JSON.stringify(result, null, 2)}\n`);
  console.log(
    `${command} ${result.status}. Results saved under the private migration workspace.`,
  );
}

async function auditSourceFiles(): Promise<void> {
  const { auditFiles } = await import('./audit-files.js');
  const { checkReviewedChecksums, readReviewedSource } =
    await import('./reviewed-inputs.js');
  const config = readSourceConfig(process.env);
  const reports = await openPrivateDirectory(config.workspace);
  const resolutions = await openPrivateDirectory(
    config.workspace,
    'resolutions',
  );
  const decisions = await loadReviewedInputs(resolutions);
  const reviewed = await withLegacySnapshot(
    config.legacy,
    async (read, source) =>
      readReviewedSource(decisions, read, {
        rows: await extractAuditRows(read, source.inventory),
        inventory: source.inventory,
      }),
  );
  const result = checkReviewedChecksums(
    await auditFiles(config.workspace, config.uploadRoot, reviewed.references),
    reviewed.corrections,
  );
  await writeReport(
    reports,
    'file-audit.json',
    `${JSON.stringify({ inspectedAt: new Date().toISOString(), scopeDecisions: reviewed.summary, ...result }, null, 2)}\n`,
  );
  const passed = result.entries.filter(
    ({ status }) => status === 'VERIFIED',
  ).length;
  console.log(
    `File audit checked ${String(result.references)} references. ${String(passed)} passed the file checks, ${String(result.references - passed)} blocked.`,
  );
  if (
    result.anomalies.some(({ blocking }) => blocking) ||
    result.skippedUnsafeEntries
  )
    process.exitCode = 1;
}

async function inspect(): Promise<void> {
  const config = readConfig(process.env);
  const reports = await openPrivateDirectory(config.workspace);
  const { anomalies, ...source } = await inspectLegacy(config.legacy);
  const target = await inspectTarget(config.target);
  if (target.missingTables.length) {
    anomalies.push({
      code: 'TARGET_TABLES_MISSING',
      message: 'See missingTables in inspection.json.',
      sourceTable: 'target',
      legacyId: '-',
      severity: 'ERROR',
      blocking: true,
      resolutionRequired: true,
    });
  }
  if (target.missingConstraints.length) {
    anomalies.push({
      code: 'TARGET_CONSTRAINTS_MISSING',
      message: 'See missingConstraints in inspection.json.',
      sourceTable: 'target',
      legacyId: '-',
      severity: 'ERROR',
      blocking: true,
      resolutionRequired: true,
    });
  }
  if (
    target.vehicleCount === null &&
    !target.missingTables.includes('vehicles')
  ) {
    anomalies.push({
      code: 'TARGET_VEHICLE_COUNT_UNAVAILABLE',
      message:
        'A reliable count requires SELECT on vehicles and no row-level filtering.',
      sourceTable: 'target',
      legacyId: '-',
      severity: 'ERROR',
      blocking: true,
      resolutionRequired: true,
    });
  }
  if (target.vehicleCount !== null && target.vehicleCount > 0) {
    anomalies.push({
      code: 'TARGET_VEHICLES_PRESENT',
      message:
        'Existing vehicles need an identity and collision review before loading.',
      sourceTable: 'target',
      legacyId: '-',
      severity: 'WARNING',
      blocking: false,
      resolutionRequired: false,
    });
  }
  const inspectedAt = new Date().toISOString();
  const report = {
    inspectedAt,
    deferredDisposition: 'DEFERRED_BY_SCOPE',
    source,
    target,
    initialAnomalyCount: anomalies.length,
  };
  await writeFindings(reports, { inspectedAt, command: 'inspect', anomalies });
  await writeReport(
    reports,
    'inspection.json',
    `${JSON.stringify(report, null, 2)}\n`,
  );
  const count = target.vehicleCount ?? 'unavailable';
  console.table(
    Object.fromEntries(
      Object.entries(source.inventory).map(([table, counts]) => [
        table,
        {
          total: counts.total,
          inScope: counts.inScope,
          deferred: counts.deferred,
          unclassified: counts.unclassified,
        },
      ]),
    ),
  );
  console.log(
    `${String(source.totals.inScopeBusinessRecords)} in scope, ${String(source.totals.deferredBusinessRecords)} deferred, ${String(source.totals.unclassifiedBusinessRecords)} unclassified.`,
  );
  console.log(
    `${String(source.totals.attachmentReferences)} attachment references. Target vehicles: ${String(count)}. ${String(anomalies.length)} initial findings. Reports saved under the migration workspace.`,
  );
  if (
    target.missingTables.length ||
    target.missingConstraints.length ||
    target.vehicleCount === null
  )
    process.exitCode = 1;
}

async function run(args: string[]): Promise<void> {
  const [command, option, date] = args;
  if (!command || (args.length === 1 && ['--help', '-h'].includes(command))) {
    console.log(
      'Usage: pnpm run migration inspect | audit | resolve | audit-files | plan | development-plan | rehearsal | development-load. Audit, resolve and both plan commands accept --as-of YYYY-MM-DD.',
    );
    return;
  }
  if (command === 'inspect' && args.length === 1) return inspect();
  if (command === 'audit-files' && args.length === 1) return auditSourceFiles();
  if (command === 'rehearsal') return runRehearsal(args.slice(1));
  if (command === 'development-load') return runRehearsal(args.slice(1), true);
  const datedCommands = {
    audit,
    resolve: resolveFindings,
    plan: createPlan,
    'development-plan': createDevelopmentPlan,
  };
  if (
    command === 'audit' ||
    command === 'resolve' ||
    command === 'plan' ||
    command === 'development-plan'
  ) {
    const runSourceCommand = datedCommands[command];
    if (args.length === 1) return runSourceCommand(manilaDate(new Date()));
    if (args.length === 3 && option === '--as-of') {
      const day = z.iso.date().safeParse(date);
      if (day.success && !day.data.startsWith('0000-'))
        return runSourceCommand(day.data);
      throw new InspectionError(
        'The audit date must be a valid calendar day in YYYY-MM-DD format.',
        2,
      );
    }
  }
  throw new InspectionError(
    'Unsupported command or flags. Run pnpm run migration --help.',
    2,
  );
}

try {
  await run(process.argv.slice(2));
} catch (error) {
  console.error(
    error instanceof InspectionError
      ? error.message
      : 'Migration command failed. Check workspace access and local database configuration.',
  );
  process.exitCode = error instanceof InspectionError ? error.exitCode : 3;
}
