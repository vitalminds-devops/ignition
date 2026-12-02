import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readConfig, REPOSITORY_ROOT } from '../../scripts/migration/config.js';
import { summarizeInventory } from '../../scripts/migration/inventory.js';
import type { Snapshot } from '../../scripts/migration/inventory.js';
import { hasReadOnlyGrants } from '../../scripts/migration/legacy.js';

const ENV = {
  LEGACY_DATABASE_NAME: 'legacy_snapshot',
  LEGACY_DATABASE_USER: 'reader',
  LEGACY_DATABASE_PASSWORD: 'synthetic-legacy-password',
  MIGRATION_TARGET_DATABASE_URL:
    'postgresql://reader:synthetic-target-password@127.0.0.1/vms_fixture?schema=fixture',
};

describe('migration configuration', () => {
  it('resolves the default workspace from the repository and uses the explicit target', () => {
    expect(readConfig(ENV)).toMatchObject({
      legacy: { host: '127.0.0.1', port: 3307, database: 'legacy_snapshot' },
      target: { database: 'vms_fixture', schema: 'fixture' },
      workspace: join(REPOSITORY_ROOT, 'migration-workspace'),
    });
  });

  it('never falls back to the application or Prisma migration URLs', () => {
    expect(() =>
      readConfig({
        ...ENV,
        MIGRATION_TARGET_DATABASE_URL: undefined,
        DATABASE_URL: ENV.MIGRATION_TARGET_DATABASE_URL,
        MIGRATION_DATABASE_URL: ENV.MIGRATION_TARGET_DATABASE_URL,
      }),
    ).toThrow('Invalid migration settings: MIGRATION_TARGET_DATABASE_URL');
  });

  it.each([
    ['LEGACY_DATABASE_HOST', 'db.example.test'],
    ['LEGACY_DATABASE_PORT', '65536'],
    ['LEGACY_DATABASE_PASSWORD', ''],
    ['MIGRATION_ALLOW_WRITE', 'true'],
    [
      'MIGRATION_TARGET_DATABASE_URL',
      'postgresql://reader:synthetic-target-password@db.example.test/vms_fixture',
    ],
    [
      'MIGRATION_TARGET_DATABASE_URL',
      'postgresql://reader:synthetic-target-password@127.0.0.1/vms_fixture?host=db.example.test',
    ],
    [
      'MIGRATION_TARGET_DATABASE_URL',
      'postgresql://reader:synthetic-target-password@127.0.0.1/vms_fixture?schema=a&schema=b',
    ],
  ])('rejects unsafe or invalid %s with a redacted error', (key, value) => {
    expect(() => readConfig({ ...ENV, [key]: value })).toThrow(
      `Invalid migration settings: ${key}`,
    );
  });
});

describe('legacy reader privileges', () => {
  const usage = 'GRANT USAGE ON *.* TO `reader`@`localhost`';
  const select = 'GRANT SELECT ON `legacy_snapshot`.* TO `reader`@`localhost`';

  it('accepts only account usage and scoped select', () => {
    expect(hasReadOnlyGrants([usage, select], 'legacy_snapshot')).toBe(true);
  });

  it.each([
    'GRANT SELECT ON *.* TO `reader`@`localhost`',
    'GRANT SELECT ON `different`.* TO `reader`@`localhost`',
    'GRANT UPDATE ON `legacy_snapshot`.* TO `reader`@`localhost`',
    'GRANT `privileged_role` TO `reader`@`localhost`',
    `${select} WITH GRANT OPTION`,
  ])(
    'rejects extra privileges even with the expected SELECT grant',
    (extra) => {
      expect(hasReadOnlyGrants([usage, select, extra], 'legacy_snapshot')).toBe(
        false,
      );
    },
  );
});

describe('migration inventory', () => {
  const snapshot: Snapshot = {
    vehicles: [
      { id: '1', ownership: 2, detailCount: 0, missingCategory: 0 },
      { id: '2', ownership: 1, detailCount: 0, missingCategory: 0 },
      { id: '3', ownership: 7, detailCount: 0, missingCategory: 0 },
    ],
    drivers: [
      {
        id: '4',
        missingFront: 0,
        missingBack: 1,
        invalidIssuedDay: 1,
        invalidExpiryDay: 0,
        reversedLicenseDates: 0,
      },
    ],
    insurance: [
      { id: '5', vehicleId: '1', missingDocument: 0, voided: 1 },
      { id: '6', vehicleId: '2', missingDocument: 1, voided: 0 },
      { id: '7', vehicleId: '99', missingDocument: 1, voided: 0 },
    ],
    registration: [],
    job_orders: [
      { id: '8', vehicleId: '1' },
      { id: '9', vehicleId: '2' },
      { id: '10', vehicleId: '3' },
    ],
    job_order_materials: [
      { id: '11', orderId: '8' },
      { id: '12', orderId: '9' },
    ],
    jo_receipt: [
      { id: '13', orderId: '8', missingFile: 0 },
      { id: '14', orderId: '9', missingFile: 0 },
      { id: '15', orderId: '10', missingFile: 0 },
      { id: '16', orderId: '99', missingFile: 1 },
    ],
  };

  it('accounts for all source rows and inherits scope down both parent levels', () => {
    const report = summarizeInventory(snapshot);
    expect(report.totals).toEqual({
      sourceBusinessTableRows: 16,
      inScopeBusinessRecords: 6,
      deferredBusinessRecords: 5,
      unclassifiedBusinessRecords: 5,
      attachmentReferences: 3,
      missingAttachmentReferences: 1,
    });
    expect(report.inventory.vehicles.deferredIds).toEqual(['2']);
    expect(report.inventory.jo_receipt.deferredIds).toEqual(['14']);
    expect(report.inventory.jo_receipt.unclassifiedIds).toEqual(['15', '16']);
  });

  it('keeps a company vehicle with missing details in scope and reports actionable findings', () => {
    const { inventory, anomalies } = summarizeInventory(snapshot);
    expect(inventory.vehicles.inScope).toBe(1);
    expect(anomalies.map(({ code, legacyId }) => [code, legacyId])).toEqual([
      ['COMPANY_DETAILS_MISSING', '1'],
      ['UNKNOWN_OWNERSHIP', '3'],
      ['ATTACHMENT_REFERENCE_MISSING', '4'],
      ['LICENSE_ISSUE_DATE_INVALID', '4'],
      ['VOID_ATTRIBUTION_REQUIRED', '5'],
      ['ORPHANED_PARENT', '7'],
      ['ORPHANED_PARENT', '16'],
    ]);
    expect(
      anomalies.every(
        ({ blocking, resolutionRequired }) => blocking && resolutionRequired,
      ),
    ).toBe(true);
  });
});
