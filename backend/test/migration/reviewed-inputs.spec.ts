import { describe, expect, it } from 'vitest';
import type { Reference } from '../../scripts/migration/audit-files.js';
import type { AuditRows } from '../../scripts/migration/extract-audit.js';
import { summarizeInventory } from '../../scripts/migration/inventory.js';
import {
  applyReviewedInputs,
  checkReviewedChecksums,
  parseReviewedInputs,
} from '../../scripts/migration/reviewed-inputs.js';

const sourceFingerprint = 'a'.repeat(64);
const fileSha256 = 'b'.repeat(64);
const at = '2026-12-02T00:00:00Z';
const recordedAt = at;
const row = {
  table: 'insurance' as const,
  id: '17',
  vehicleId: '9',
  start: '2025-01-01',
  end: '2025-12-31',
  voided: true,
  userId: null,
  createdAt: null,
  updatedAt: null,
};
const entry = {
  sourceTable: 'insurance',
  legacyId: '17',
  sourceFingerprint,
  vehicleLegacyId: '9',
  snapshotDates: { startDate: row.start, endDate: row.end },
  approvedDates: { startDate: '2026-01-01', endDate: '2026-12-31' },
  snapshotFilename: 'old.jpg',
  recordedFilename: 'new.pdf',
  existingFileLinks: [],
  legacyStatus: 'VOIDED',
  fileStatus: 'VERIFIED',
  fileSha256,
  observedMime: 'application/pdf',
};
const corrections = {
  version: 1,
  state: 'APPROVED_DATES_FOR_MIGRATION_REVIEW',
  approval: { at, source: 'Test approval' },
  entries: [entry],
};
const deferrals = {
  version: 1,
  recordedAt,
  entries: [
    {
      sourceTable: 'drivers',
      legacyId: '5',
      sourceFingerprint,
      disposition: 'DEFERRED_BY_SCOPE',
      reason: 'No document',
      deferredAttachmentFields: ['licenseFront', 'licenseBack'],
      affectedInScopeJobOrderIds: [],
    },
  ],
};
const rows: AuditRows = {
  vehicles: [],
  companyDetails: [],
  drivers: [],
  compliance: [row],
  orders: [],
  materials: [],
  receipts: [],
  companyIds: [],
  mechanicIds: [],
  departments: [],
  users: [],
};
const references: Reference[] = [
  { table: 'drivers', id: '5', kind: 'licenseFront', filename: 'front.jpg' },
  { table: 'drivers', id: '5', kind: 'licenseBack', filename: 'back.jpg' },
  { table: 'insurance', id: '17', kind: 'insurance', filename: 'old.jpg' },
];

it('maps a reviewed zero issue date to null and rejects a changed record', () => {
  const driver = {
    id: '5',
    firstName: 'Example',
    middleName: null,
    lastName: 'Driver',
    birthdate: '1990-01-01',
    contact: '09171234567',
    partner: null,
    license: 'EXAMPLE-1',
    licenseType: 'Professional',
    issued: '0000-00-00',
    expires: '2027-01-01',
    status: 'active',
    userId: null,
    createdAt: null,
    updatedAt: null,
  };
  const input = parseReviewedInputs(undefined, undefined, undefined, {
    version: 1,
    approvedAt: at,
    unavailableIssueDates: [
      {
        sourceTable: 'drivers',
        legacyId: '5',
        sourceFingerprint,
        evidenceNote: 'The original license does not record a date.',
      },
    ],
    vehicleCategories: [],
  });
  const source = {
    rows: { ...rows, drivers: [driver] },
    inventory,
    references,
    fingerprints: new Map([['drivers:5', sourceFingerprint]]),
  };
  const reviewed = applyReviewedInputs(input, source);
  expect(reviewed.rows.drivers[0]?.issued).toBeNull();
  expect(driver.issued).toBe('0000-00-00');
  expect(reviewed.summary.driversWithUnknownLicenseIssueDate).toEqual(['5']);
  expect(() =>
    applyReviewedInputs(input, { ...source, fingerprints: new Map() }),
  ).toThrow('stale');
  expect(() =>
    applyReviewedInputs(input, {
      ...source,
      rows: { ...rows, drivers: [{ ...driver, issued: '2024-01-01' }] },
    }),
  ).toThrow('stale');

  const secondPass = parseReviewedInputs(
    undefined,
    undefined,
    undefined,
    undefined,
    {
      version: 1,
      approvedAt: at,
      decisions: [
        {
          sourceTable: 'drivers',
          legacyId: '5',
          sourceFingerprint,
          evidenceNote:
            'The birthdate was confirmed and the issue date is unknown.',
          birthdate: '1991-01-01',
          licenseIssuedOn: null,
        },
      ],
    },
  );
  const corrected = applyReviewedInputs(secondPass, source);
  expect(corrected.rows.drivers[0]).toMatchObject({
    birthdate: '1991-01-01',
    issued: null,
    expires: driver.expires,
  });
  expect(() =>
    applyReviewedInputs(secondPass, { ...source, fingerprints: new Map() }),
  ).toThrow('stale');
});
const { inventory } = summarizeInventory({
  vehicles: [],
  drivers: [
    {
      id: '5',
      missingFront: 0,
      missingBack: 0,
      invalidIssuedDay: 0,
      invalidExpiryDay: 0,
      reversedLicenseDates: 0,
    },
  ],
  insurance: [],
  registration: [],
  job_orders: [],
  job_order_materials: [],
  jo_receipt: [],
});
const source = {
  rows,
  references,
  inventory,
  fingerprints: new Map([
    ['insurance:17', sourceFingerprint],
    ['drivers:5', sourceFingerprint],
  ]),
};

it('defers a company vehicle with no details and removes its compliance document from the file plan', () => {
  const input = parseReviewedInputs(
    undefined,
    undefined,
    undefined,
    undefined,
    {
      version: 1,
      approvedAt: at,
      decisions: [
        {
          sourceTable: 'vehicles',
          legacyId: '9',
          sourceFingerprint,
          disposition: 'DEFERRED_BY_SCOPE',
          evidenceNote: 'The owning company is unknown.',
        },
      ],
    },
  );
  const reviewed = applyReviewedInputs(input, {
    ...source,
    inventory: {
      ...inventory,
      vehicles: { ...inventory.vehicles, inScope: 1, inScopeIds: ['9'] },
      insurance: { ...inventory.insurance, inScope: 1, inScopeIds: ['17'] },
    },
    fingerprints: new Map([['vehicles:9', sourceFingerprint]]),
  });
  expect(reviewed.inventory.vehicles.deferredIds).toEqual(['9']);
  expect(reviewed.inventory.insurance.deferredIds).toEqual(['17']);
  expect(reviewed.rows.compliance).toEqual([]);
  expect(reviewed.references.some(({ table }) => table === 'insurance')).toBe(
    false,
  );
});

describe('reviewed migration scope', () => {
  it('restores missing company details only with a matching company and reviewed category', () => {
    const fields = {
      version: 1,
      approvedAt: at,
      unavailableIssueDates: [],
      vehicleCategories: [
        {
          sourceTable: 'vehicles',
          legacyId: '9',
          sourceFingerprint,
          category: 'Backhoe',
          evidenceNote: 'Reviewed category',
        },
      ],
    };
    const decisions = {
      version: 1,
      approvedAt: at,
      decisions: [
        {
          sourceTable: 'vehicles',
          legacyId: '9',
          sourceFingerprint,
          disposition: 'RESTORE_COMPANY_DETAILS',
          companyId: '7',
          companyName: 'Example Finance',
          evidenceNote: 'Owner confirmed the company.',
        },
      ],
    };
    const input = parseReviewedInputs(
      undefined,
      undefined,
      undefined,
      fields,
      decisions,
    );
    const fixture = {
      ...source,
      inventory: {
        ...inventory,
        vehicles: { ...inventory.vehicles, inScope: 1, inScopeIds: ['9'] },
      },
      fingerprints: new Map([['vehicles:9', sourceFingerprint]]),
      confirmedCompanies: new Map([['7', 'Example Finance']]),
    };
    const restored = applyReviewedInputs(input, fixture);
    expect(restored.rows.companyDetails).toEqual([
      expect.objectContaining({
        vehicleId: '9',
        companyId: '7',
        category: 'Backhoe',
      }),
    ]);
    expect(restored.inventory.vehicles.inScopeIds).toEqual(['9']);
    expect(() =>
      applyReviewedInputs(input, {
        ...fixture,
        confirmedCompanies: new Map([['7', 'Different Company']]),
      }),
    ).toThrow('inapplicable');
  });
  const complianceDeferrals = {
    version: 1,
    recordedAt,
    entries: [
      {
        sourceTable: 'insurance',
        legacyId: '17',
        sourceFingerprint,
        disposition: 'DEFERRED_BY_SCOPE',
        reason: 'Original actor is unknown',
      },
    ],
  };
  const scopeWithPeriod = {
    ...inventory,
    insurance: {
      ...inventory.insurance,
      total: 1,
      inScope: 1,
      inScopeIds: ['17'],
    },
  };

  it('defers a voided period and its attachment and preserves its approved correction for follow-up', () => {
    const result = applyReviewedInputs(
      parseReviewedInputs(corrections, undefined, complianceDeferrals),
      { ...source, inventory: scopeWithPeriod },
    );
    expect(result.inventory.insurance).toMatchObject({
      total: 1,
      inScope: 0,
      deferred: 1,
      deferredIds: ['17'],
    });
    expect(result.rows.compliance).toEqual([]);
    expect(result.references.map(({ table }) => table)).toEqual([
      'drivers',
      'drivers',
    ]);
    expect(result.summary.complianceDateCorrections).toEqual([]);
    expect(result.summary.deferredComplianceDateCorrections).toEqual([
      {
        sourceTable: 'insurance',
        legacyId: '17',
        startDate: '2026-01-01',
        endDate: '2026-12-31',
      },
    ]);
  });

  it('rejects a compliance deferral if the period is active', () => {
    expect(() =>
      applyReviewedInputs(
        parseReviewedInputs(undefined, undefined, complianceDeferrals),
        {
          ...source,
          inventory: scopeWithPeriod,
          rows: { ...rows, compliance: [{ ...row, voided: false }] },
        },
      ),
    ).toThrow('Compliance period deferral');
  });

  it('defers an active period only with an explicit unavailable-reference decision', () => {
    const active = {
      ...source,
      inventory: scopeWithPeriod,
      rows: { ...rows, compliance: [{ ...row, voided: false }] },
    };
    const withoutReference = {
      ...complianceDeferrals,
      entries: [
        { ...complianceDeferrals.entries[0], basis: 'REFERENCE_UNAVAILABLE' },
      ],
    };
    const result = applyReviewedInputs(
      parseReviewedInputs(undefined, undefined, withoutReference),
      active,
    );
    expect(result.inventory.insurance.deferredIds).toEqual(['17']);
    expect(result.references.some(({ table }) => table === 'insurance')).toBe(
      false,
    );
  });

  it('uses corrected dates and the actual file extension in memory and defers both driver images', () => {
    const result = applyReviewedInputs(
      parseReviewedInputs(corrections, deferrals),
      source,
    );
    expect(result.rows.compliance[0]).toMatchObject({
      start: '2026-01-01',
      end: '2026-12-31',
      voided: true,
    });
    expect(source.rows.compliance[0]?.start).toBe('2025-01-01');
    expect(result.inventory.drivers).toMatchObject({
      total: 1,
      inScope: 0,
      deferred: 1,
      deferredIds: ['5'],
    });
    expect(result.references).toEqual([
      { table: 'insurance', id: '17', kind: 'insurance', filename: 'new.pdf' },
    ]);
    expect(result.summary.deferredAttachmentReferences).toBe(2);
  });

  it('rejects a stale date decision', () => {
    expect(() =>
      applyReviewedInputs(parseReviewedInputs(corrections, undefined), {
        ...source,
        fingerprints: new Map(),
      }),
    ).toThrow('stale');
  });

  it('rejects a driver who has an in-scope job order', () => {
    const order = {
      id: '1',
      driverId: '5',
      vehicleId: '9',
      number: 'JO-2026-0001',
      serviceType: 'Repair',
      status: 'Completed',
      approvalStatus: 'Approved',
      mechanicId: null,
      requestedBy: null,
      approvedBy: null,
      completedBy: null,
      requestedAt: '2026-01-01 00:00:00',
      startedAt: null,
      completedAt: null,
      approvedAt: null,
      complaint: null,
      odometer: null,
      materialsCost: '0',
      otherCost: '0',
      totalCost: '0',
      createdAt: null,
      updatedAt: null,
    };
    expect(() =>
      applyReviewedInputs(parseReviewedInputs(undefined, deferrals), {
        ...source,
        rows: { ...rows, orders: [order] },
      }),
    ).toThrow('job order dependency');
  });

  it('blocks a replacement file whose checksum differs from the approved evidence', () => {
    const { corrections: approved } = applyReviewedInputs(
      parseReviewedInputs(corrections, undefined),
      source,
    );
    const result = checkReviewedChecksums(
      {
        references: 1,
        physicalFiles: 1,
        matchedPhysicalFiles: 1,
        unreferencedByScope: 0,
        skippedUnsafeEntries: 0,
        distinctVerifiedChecksums: 1,
        duplicateContentSets: 0,
        anomalies: [],
        entries: [
          {
            sourceTable: 'insurance',
            legacyId: '17',
            field: 'insurance',
            status: 'VERIFIED',
            mimeType: 'application/pdf',
            sha256: 'c'.repeat(64),
            sizeBytes: 20,
          },
        ],
      },
      approved,
    );
    expect(result.entries[0]?.status).toBe('BLOCKED');
    expect(result.anomalies[0]?.code).toBe('FILE_CHECKSUM_MISMATCH');
  });
});
