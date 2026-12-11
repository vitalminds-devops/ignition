import { z } from 'zod';
import type { Reference, auditFiles } from './audit-files.js';
import { extractFileReferences, isSafeLegacyFilename } from './audit-files.js';
import { InspectionError } from './config.js';
import type { AuditRows } from './extract-audit.js';
import type { BUSINESS_TABLES, summarizeInventory } from './inventory.js';
import type { LegacyReader } from './legacy.js';
import { fingerprintFindings, fingerprintSourceScope } from './resolutions.js';

const id = z.string().regex(/^\d+$/);
const fingerprint = z.string().regex(/^[a-f0-9]{64}$/);
const dates = z.strictObject({
  startDate: z.iso.date(),
  endDate: z.iso.date(),
});
const approvedDates = dates.refine(
  ({ startDate, endDate }) => startDate > '0000-12-31' && startDate < endDate,
);
const complianceTable = z.enum(['insurance', 'registration']);
const correction = z.strictObject({
  sourceTable: complianceTable,
  legacyId: id,
  sourceFingerprint: fingerprint,
  vehicleLegacyId: id,
  snapshotDates: dates,
  approvedDates,
  snapshotFilename: z.string().min(1),
  recordedFilename: z.string().refine(isSafeLegacyFilename),
  existingFileLinks: z.array(
    z.strictObject({ sourceTable: complianceTable, legacyId: id }),
  ),
  legacyStatus: z.literal('VOIDED'),
  fileStatus: z.literal('VERIFIED'),
  fileSha256: fingerprint,
  observedMime: z.enum(['application/pdf', 'image/jpeg', 'image/png']),
});
const deferral = z.strictObject({
  sourceTable: z.literal('drivers'),
  legacyId: id,
  sourceFingerprint: fingerprint,
  disposition: z.literal('DEFERRED_BY_SCOPE'),
  reason: z.string().trim().min(1),
  deferredAttachmentFields: z.tuple([
    z.literal('licenseFront'),
    z.literal('licenseBack'),
  ]),
  affectedInScopeJobOrderIds: z.tuple([]),
});
const correctionsFile = z.strictObject({
  version: z.literal(1),
  state: z.literal('APPROVED_DATES_FOR_MIGRATION_REVIEW'),
  approval: z.strictObject({
    at: z.iso.datetime({ offset: true }),
    source: z.string().trim().min(1),
  }),
  entries: z.array(correction),
});
const deferralsFile = z.strictObject({
  version: z.literal(1),
  recordedAt: z.iso.datetime({ offset: true }),
  entries: z.array(deferral),
});
const complianceDeferralsFile = z.strictObject({
  version: z.literal(1),
  recordedAt: z.iso.datetime({ offset: true }),
  entries: z.array(
    z.strictObject({
      sourceTable: complianceTable,
      legacyId: id,
      sourceFingerprint: fingerprint,
      disposition: z.literal('DEFERRED_BY_SCOPE'),
      reason: z.string().trim().min(1),
      basis: z
        .enum(['UNKNOWN_VOID_ACTOR', 'REFERENCE_UNAVAILABLE'])
        .default('UNKNOWN_VOID_ACTOR'),
    }),
  ),
});
const reviewedDriverAndVehicleFieldsFile = z.strictObject({
  version: z.literal(1),
  approvedAt: z.iso.datetime({ offset: true }),
  unavailableIssueDates: z.array(
    z.strictObject({
      sourceTable: z.literal('drivers'),
      legacyId: id,
      sourceFingerprint: fingerprint,
      evidenceNote: z.string().trim().min(1),
    }),
  ),
  vehicleCategories: z.array(
    z.strictObject({
      sourceTable: z.literal('vehicles'),
      legacyId: id,
      sourceFingerprint: fingerprint,
      category: z.string().trim().min(1).max(100),
      evidenceNote: z.string().trim().min(1),
    }),
  ),
});
const decisionFields = {
  legacyId: id,
  sourceFingerprint: fingerprint,
  evidenceNote: z.string().trim().min(1),
};
const secondPassFile = z.strictObject({
  version: z.literal(1),
  approvedAt: z.iso.datetime({ offset: true }),
  decisions: z.array(
    z.union([
      z
        .strictObject({
          ...decisionFields,
          sourceTable: z.literal('drivers'),
          licenseIssuedOn: z.null(),
          licenseExpiresOn: z.iso.date().optional(),
          birthdate: z.iso.date().optional(),
        })
        .refine(
          ({ birthdate, licenseExpiresOn }) =>
            birthdate !== undefined || licenseExpiresOn !== undefined,
        ),
      z
        .strictObject({
          ...decisionFields,
          sourceTable: z.literal('company_vehicles'),
          status: z.enum(['AVAILABLE', 'OUT_OF_SERVICE', 'FOR_DISPOSAL']),
          reason: z.string().trim().min(1).max(500).optional(),
        })
        .refine(
          ({ status, reason }) =>
            (status === 'AVAILABLE') === (reason === undefined),
        ),
      z.strictObject({
        ...decisionFields,
        sourceTable: z.literal('job_orders'),
        status: z.literal('FOR_APPROVAL'),
      }),
      z.union([
        z.strictObject({
          ...decisionFields,
          sourceTable: z.literal('vehicles'),
          disposition: z.literal('DEFERRED_BY_SCOPE'),
        }),
        z.strictObject({
          ...decisionFields,
          sourceTable: z.literal('vehicles'),
          disposition: z.literal('RESTORE_COMPANY_DETAILS'),
          companyId: id,
          companyName: z.string().trim().min(1).max(100),
        }),
      ]),
    ]),
  ),
});
type SecondPassDecision = z.output<typeof secondPassFile>['decisions'][number];

export function parseReviewedInputs(
  corrections: unknown,
  deferrals: unknown,
  complianceDeferrals?: unknown,
  reviewedFields?: unknown,
  secondPass?: unknown,
) {
  const approved = correctionsFile.optional().safeParse(corrections);
  const deferred = deferralsFile.optional().safeParse(deferrals);
  const deferredCompliance = complianceDeferralsFile
    .optional()
    .safeParse(complianceDeferrals);
  const fields = reviewedDriverAndVehicleFieldsFile
    .optional()
    .safeParse(reviewedFields);
  const second = secondPassFile.optional().safeParse(secondPass);
  if (!approved.success)
    throw new InspectionError(
      'The private compliance-date-corrections.json file is invalid.',
      2,
    );
  if (!deferred.success)
    throw new InspectionError(
      'The private driver-deferrals.json file is invalid.',
      2,
    );
  if (!deferredCompliance.success)
    throw new InspectionError(
      'The private compliance-deferrals.json file is invalid.',
      2,
    );
  if (!fields.success)
    throw new InspectionError(
      'The private reviewed-driver-and-vehicle-fields.json file is invalid.',
      2,
    );
  if (!second.success)
    throw new InspectionError(
      'The private second-pass-decisions.json file is invalid.',
      2,
    );
  return {
    corrections: approved.data,
    deferrals: deferred.data,
    complianceDeferrals: deferredCompliance.data,
    reviewedFields: fields.data,
    secondPass: second.data,
  };
}

export type ReviewedInputs = ReturnType<typeof parseReviewedInputs>;
type Inventory = ReturnType<typeof summarizeInventory>['inventory'];
type Files = Awaited<ReturnType<typeof auditFiles>>;
type Correction = z.output<typeof correction>;

const keyFor = (table: string, legacyId: string) => `${table}:${legacyId}`;

export async function readReviewedSource(
  input: ReviewedInputs,
  read: LegacyReader,
  source: { rows: AuditRows; inventory: Inventory },
) {
  const { rows, inventory } = source;
  const references = await extractFileReferences(read, inventory);
  const decisions = [
    ...(input.corrections?.entries ?? []),
    ...(input.deferrals?.entries ?? []),
    ...(input.complianceDeferrals?.entries ?? []),
    ...(input.reviewedFields?.unavailableIssueDates ?? []),
    ...(input.reviewedFields?.vehicleCategories ?? []),
    ...(input.secondPass?.decisions ?? []),
  ];
  const fingerprints = await fingerprintFindings(
    read,
    decisions.map(({ sourceTable, legacyId }) => ({
      sourceTable,
      legacyId,
      resolutionRequired: true,
    })),
  );
  const companyIds = (input.secondPass?.decisions ?? []).flatMap((decision) =>
    decision.sourceTable === 'vehicles' &&
    decision.disposition === 'RESTORE_COMPANY_DETAILS'
      ? [decision.companyId]
      : [],
  );
  const companies = companyIds.length
    ? await read<{ id: string; name: string }>(
        'SELECT CAST(id AS CHAR) AS id, name FROM vehicle_companies WHERE id IN (?)',
        [companyIds],
      )
    : [];
  const reviewed = applyReviewedInputs(input, {
    rows,
    inventory,
    references,
    fingerprints,
    confirmedCompanies: new Map(companies.map(({ id, name }) => [id, name])),
  });
  const scopeFingerprint = await fingerprintSourceScope(read, {
    vehicles: inventory.vehicles.inScopeIds,
    drivers: inventory.drivers.inScopeIds,
    insurance: inventory.insurance.inScopeIds,
    registration: inventory.registration.inScopeIds,
    job_orders: inventory.job_orders.inScopeIds,
    job_order_materials: inventory.job_order_materials.inScopeIds,
    jo_receipt: inventory.jo_receipt.inScopeIds,
    company_vehicles: rows.companyDetails.map(({ id }) => id),
  });
  return { ...reviewed, rawSource: { inventory, rows, scopeFingerprint } };
}

function validateDeferrals(
  input: ReviewedInputs,
  rows: AuditRows,
  inventory: Inventory,
  fingerprints: ReadonlyMap<string, string>,
): string[] {
  const drivers = new Set<string>();
  for (const entry of input.deferrals?.entries ?? []) {
    const { legacyId, sourceFingerprint } = entry;
    if (
      drivers.has(legacyId) ||
      !inventory.drivers.inScopeIds.includes(legacyId) ||
      sourceFingerprint !== fingerprints.get(keyFor('drivers', legacyId))
    ) {
      throw new InspectionError(
        `Driver deferral is duplicate, out of scope, or stale for legacy ID ${legacyId}.`,
        1,
      );
    }
    if (rows.orders.some(({ driverId }) => driverId === legacyId)) {
      throw new InspectionError(
        `Driver deferral has an in-scope job order dependency for legacy ID ${legacyId}.`,
        1,
      );
    }
    drivers.add(legacyId);
  }
  return [...drivers];
}

function validateCorrections(
  input: ReviewedInputs,
  rows: AuditRows,
  references: Reference[],
  fingerprints: ReadonlyMap<string, string>,
): Map<string, Correction> {
  const corrections = new Map<string, Correction>();
  for (const entry of input.corrections?.entries ?? []) {
    const {
      sourceTable,
      legacyId,
      sourceFingerprint,
      vehicleLegacyId,
      snapshotDates,
      snapshotFilename,
    } = entry;
    const key = keyFor(sourceTable, legacyId);
    const row = rows.compliance.find(
      ({ table, id }) => table === sourceTable && id === legacyId,
    );
    const reference = references.find(
      ({ table, id }) => table === sourceTable && id === legacyId,
    );
    if (
      corrections.has(key) ||
      sourceFingerprint !== fingerprints.get(key) ||
      !row?.voided ||
      row.vehicleId !== vehicleLegacyId ||
      row.start !== snapshotDates.startDate ||
      row.end !== snapshotDates.endDate ||
      reference?.filename !== snapshotFilename
    ) {
      throw new InspectionError(
        `Compliance correction is duplicate, out of scope, or stale for ${sourceTable} legacy ID ${legacyId}.`,
        1,
      );
    }
    corrections.set(key, entry);
  }
  return corrections;
}

function validateComplianceDeferrals(
  input: ReviewedInputs,
  source: {
    rows: AuditRows;
    inventory: Inventory;
    fingerprints: ReadonlyMap<string, string>;
  },
) {
  const deferred = new Map<
    string,
    z.output<typeof complianceDeferralsFile>['entries'][number]
  >();
  for (const entry of input.complianceDeferrals?.entries ?? []) {
    const { sourceTable, legacyId, sourceFingerprint, basis } = entry;
    const key = keyFor(sourceTable, legacyId);
    const row = source.rows.compliance.find(
      ({ table, id }) => table === sourceTable && id === legacyId,
    );
    if (
      deferred.has(key) ||
      !row ||
      row.voided !== (basis === 'UNKNOWN_VOID_ACTOR') ||
      !source.inventory[sourceTable].inScopeIds.includes(legacyId) ||
      sourceFingerprint !== source.fingerprints.get(key)
    ) {
      throw new InspectionError(
        `Compliance period deferral is duplicate, out of scope, or stale for ${sourceTable} legacy ID ${legacyId}.`,
        1,
      );
    }
    deferred.set(key, entry);
  }
  return deferred;
}

function deferInventoryRows(
  inventory: Inventory,
  table: (typeof BUSINESS_TABLES)[number],
  deferred: ReadonlySet<string>,
): Inventory[string] {
  const counts = inventory[table];
  const deferredIds = counts.inScopeIds.filter((legacyId) =>
    deferred.has(keyFor(table, legacyId)),
  );
  return {
    ...counts,
    inScope: counts.inScope - deferredIds.length,
    deferred: counts.deferred + deferredIds.length,
    inScopeIds: counts.inScopeIds.filter(
      (legacyId) => !deferred.has(keyFor(table, legacyId)),
    ),
    deferredIds: [...counts.deferredIds, ...deferredIds],
  };
}

function reviewSecondPass(
  input: ReviewedInputs,
  source: {
    rows: AuditRows;
    inventory: Inventory;
    fingerprints: ReadonlyMap<string, string>;
    confirmedCompanies?: ReadonlyMap<string, string>;
  },
  deferred: Set<string>,
) {
  const { rows, inventory, fingerprints } = source;
  const seen = new Set<string>();
  const drivers = new Map<
    string,
    Extract<SecondPassDecision, { sourceTable: 'drivers' }>
  >();
  const statuses = new Map<
    string,
    'VEHICLE_STATUS_REVIEW' | 'JOB_ORDER_STATUS_REVIEW'
  >();
  const vehicleIds = new Set<string>();
  const restoredCompanies = new Map<string, string>();

  for (const decision of input.secondPass?.decisions ?? []) {
    const { sourceTable, legacyId, sourceFingerprint } = decision;
    const key = keyFor(sourceTable, legacyId);
    const invalid = () =>
      new InspectionError(
        `Second-pass decision is duplicate, inapplicable, or stale for ${sourceTable} legacy ID ${legacyId}.`,
        1,
      );
    if (
      seen.has(key) ||
      deferred.has(key) ||
      fingerprints.get(key) !== sourceFingerprint
    )
      throw invalid();
    seen.add(key);
    switch (sourceTable) {
      case 'drivers': {
        const row = rows.drivers.find(({ id }) => id === legacyId);
        if (!row || !inventory.drivers.inScopeIds.includes(legacyId))
          throw invalid();
        drivers.set(legacyId, decision);
        break;
      }
      case 'company_vehicles': {
        const detail = rows.companyDetails.find(({ id }) => id === legacyId);
        const expected = {
          'Out of Service': 'OUT_OF_SERVICE',
          'For Disposal': 'FOR_DISPOSAL',
          Assigned: 'AVAILABLE',
          'Under Inspection': 'OUT_OF_SERVICE',
        } as const;
        if (
          !detail ||
          expected[detail.status as keyof typeof expected] !== decision.status
        )
          throw invalid();
        statuses.set(key, 'VEHICLE_STATUS_REVIEW');
        break;
      }
      case 'job_orders': {
        const row = rows.orders.find(({ id }) => id === legacyId);
        if (row?.status !== 'In Progress' || row.approvalStatus !== 'Pending')
          throw invalid();
        statuses.set(key, 'JOB_ORDER_STATUS_REVIEW');
        break;
      }
      case 'vehicles':
        if (
          !inventory.vehicles.inScopeIds.includes(legacyId) ||
          rows.companyDetails.some(({ vehicleId }) => vehicleId === legacyId)
        )
          throw invalid();
        if (decision.disposition === 'DEFERRED_BY_SCOPE') {
          vehicleIds.add(legacyId);
          deferred.add(key);
        } else {
          if (
            source.confirmedCompanies?.get(decision.companyId) !==
            decision.companyName
          )
            throw invalid();
          restoredCompanies.set(legacyId, decision.companyId);
        }
    }
  }
  const orderIds = new Set(
    rows.orders
      .filter(({ vehicleId }) => vehicleIds.has(vehicleId))
      .map(({ id }) => id),
  );
  for (const row of rows.compliance)
    if (vehicleIds.has(row.vehicleId)) deferred.add(keyFor(row.table, row.id));
  for (const id of orderIds) deferred.add(keyFor('job_orders', id));
  for (const row of rows.materials)
    if (orderIds.has(row.orderId))
      deferred.add(keyFor('job_order_materials', row.id));
  for (const row of rows.receipts)
    if (orderIds.has(row.orderId)) deferred.add(keyFor('jo_receipt', row.id));

  return { drivers, statuses, restoredCompanies };
}

export function applyReviewedInputs(
  input: ReviewedInputs,
  source: {
    rows: AuditRows;
    inventory: Inventory;
    references: Reference[];
    fingerprints: ReadonlyMap<string, string>;
    confirmedCompanies?: ReadonlyMap<string, string>;
  },
) {
  const { rows, inventory, references, fingerprints } = source;
  const deferredIds = validateDeferrals(input, rows, inventory, fingerprints);
  const corrections = validateCorrections(
    input,
    rows,
    references,
    fingerprints,
  );
  const deferredCompliance = validateComplianceDeferrals(input, source);
  const deferred = new Set([
    ...deferredIds.map((legacyId) => keyFor('drivers', legacyId)),
    ...deferredCompliance.keys(),
  ]);
  const secondPass = reviewSecondPass(input, source, deferred);
  const unavailableIssueDates = new Set<string>();
  for (const entry of input.reviewedFields?.unavailableIssueDates ?? []) {
    const { legacyId, sourceFingerprint } = entry;
    const key = keyFor('drivers', legacyId);
    const row = rows.drivers.find(({ id }) => id === legacyId);
    if (
      unavailableIssueDates.has(legacyId) ||
      secondPass.drivers.has(legacyId) ||
      deferred.has(key) ||
      !inventory.drivers.inScopeIds.includes(legacyId) ||
      row?.issued !== '0000-00-00' ||
      sourceFingerprint !== fingerprints.get(key)
    )
      throw new InspectionError(
        `Unavailable license issue date is duplicate, out of scope, or stale for driver legacy ID ${legacyId}.`,
        1,
      );
    unavailableIssueDates.add(legacyId);
  }
  const vehicleCategories = new Map<string, string>();
  for (const { legacyId, sourceFingerprint, category } of input.reviewedFields
    ?.vehicleCategories ?? []) {
    const details = rows.companyDetails.filter(
      ({ vehicleId }) => vehicleId === legacyId,
    );
    if (
      vehicleCategories.has(legacyId) ||
      !inventory.vehicles.inScopeIds.includes(legacyId) ||
      details.length > 1 ||
      details[0]?.category?.trim() ||
      sourceFingerprint !== fingerprints.get(keyFor('vehicles', legacyId))
    )
      throw new InspectionError(
        `Vehicle category is duplicate, out of scope, already recorded, or stale for vehicle legacy ID ${legacyId}.`,
        1,
      );
    vehicleCategories.set(legacyId, category);
  }
  const dateCorrections = [...corrections.values()].map(
    ({ sourceTable, legacyId, approvedDates }) => ({
      sourceTable,
      legacyId,
      ...approvedDates,
    }),
  );
  const restoredDetails = [...secondPass.restoredCompanies].map(
    ([vehicleId, companyId]) => {
      const category = vehicleCategories.get(vehicleId);
      if (!category)
        throw new InspectionError(
          `Restored company vehicle legacy ID ${vehicleId} needs a verified category.`,
          1,
        );
      return {
        id: `reviewed:${vehicleId}`,
        vehicleId,
        companyId,
        category,
        partner: null,
        status: 'Available',
        mvNumber: '',
        orNumber: '',
        insuranceNumber: '',
        registrationNumber: '',
      };
    },
  );
  return {
    inventory: {
      ...inventory,
      vehicles: deferInventoryRows(inventory, 'vehicles', deferred),
      drivers: deferInventoryRows(inventory, 'drivers', deferred),
      insurance: deferInventoryRows(inventory, 'insurance', deferred),
      registration: deferInventoryRows(inventory, 'registration', deferred),
      job_orders: deferInventoryRows(inventory, 'job_orders', deferred),
      job_order_materials: deferInventoryRows(
        inventory,
        'job_order_materials',
        deferred,
      ),
      jo_receipt: deferInventoryRows(inventory, 'jo_receipt', deferred),
    },
    rows: {
      ...rows,
      vehicles: rows.vehicles.filter(
        ({ id }) => !deferred.has(keyFor('vehicles', id)),
      ),
      orders: rows.orders.filter(
        ({ id }) => !deferred.has(keyFor('job_orders', id)),
      ),
      materials: rows.materials.filter(
        ({ id }) => !deferred.has(keyFor('job_order_materials', id)),
      ),
      receipts: rows.receipts.filter(
        ({ id }) => !deferred.has(keyFor('jo_receipt', id)),
      ),
      companyDetails: [
        ...rows.companyDetails.map((row) => ({
          ...row,
          category: vehicleCategories.get(row.vehicleId) ?? row.category,
        })),
        ...restoredDetails,
      ],
      companyIds: [
        ...new Set([
          ...rows.companyIds,
          ...secondPass.restoredCompanies.values(),
        ]),
      ],
      drivers: rows.drivers
        .filter(({ id }) => !deferred.has(keyFor('drivers', id)))
        .map((row) => {
          const decision = secondPass.drivers.get(row.id);
          if (decision)
            return {
              ...row,
              issued: decision.licenseIssuedOn,
              expires: decision.licenseExpiresOn ?? row.expires,
              birthdate: decision.birthdate ?? row.birthdate,
            };
          return unavailableIssueDates.has(row.id)
            ? { ...row, issued: null }
            : row;
        }),
      compliance: rows.compliance
        .filter(({ table, id }) => !deferred.has(keyFor(table, id)))
        .map((row) => {
          const approved = corrections.get(
            keyFor(row.table, row.id),
          )?.approvedDates;
          return approved
            ? { ...row, start: approved.startDate, end: approved.endDate }
            : row;
        }),
    },
    references: references
      .filter(({ table, id }) => !deferred.has(keyFor(table, id)))
      .map((reference) => {
        const corrected = corrections.get(
          keyFor(reference.table, reference.id),
        );
        return corrected
          ? { ...reference, filename: corrected.recordedFilename }
          : reference;
      }),
    deferred,
    corrections,
    vehicleCategories,
    restoredCompanies: secondPass.restoredCompanies,
    reviewedStatuses: secondPass.statuses,
    summary: {
      deferredDriverIds: deferredIds,
      driversWithUnknownLicenseIssueDate: [
        ...unavailableIssueDates,
        ...secondPass.drivers.keys(),
      ].sort(),
      secondPassDecisions: input.secondPass?.decisions,
      vehicleCategoryMappings: [...vehicleCategories].map(
        ([legacyId, name]) => ({
          legacyId,
          lookupType: 'VEHICLE_CATEGORY' as const,
          name,
        }),
      ),
      deferredCompliancePeriods: [...deferredCompliance.values()].map(
        ({ sourceTable, legacyId }) => ({ sourceTable, legacyId }),
      ),
      complianceDateCorrections: dateCorrections.filter(
        ({ sourceTable, legacyId }) =>
          !deferred.has(keyFor(sourceTable, legacyId)),
      ),
      deferredComplianceDateCorrections: dateCorrections.filter(
        ({ sourceTable, legacyId }) =>
          deferred.has(keyFor(sourceTable, legacyId)),
      ),
      deferredAttachmentReferences: references.filter(({ table, id }) =>
        deferred.has(keyFor(table, id)),
      ).length,
    },
  };
}

export function checkReviewedChecksums(
  files: Files,
  corrections: ReadonlyMap<string, Correction>,
): Files {
  const anomalies = [...files.anomalies];
  const entries = files.entries.map((entry): Files['entries'][number] => {
    const corrected = corrections.get(
      keyFor(entry.sourceTable, entry.legacyId),
    );
    if (
      !corrected ||
      entry.status !== 'VERIFIED' ||
      (entry.sha256 === corrected.fileSha256 &&
        entry.mimeType === corrected.observedMime)
    )
      return entry;
    anomalies.push({
      sourceTable: entry.sourceTable,
      legacyId: entry.legacyId,
      field: entry.field,
      code: 'FILE_CHECKSUM_MISMATCH',
      message: 'The file no longer matches the approved correction evidence.',
      severity: 'ERROR',
      blocking: true,
      resolutionRequired: true,
    });
    return { ...entry, status: 'BLOCKED' };
  });
  return { ...files, entries, anomalies };
}
