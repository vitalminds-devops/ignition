import { describe, expect, it } from 'vitest';
import { auditSource } from '../../scripts/migration/audit.js';
import type { AuditRows } from '../../scripts/migration/extract-audit.js';
import { summarizeInventory } from '../../scripts/migration/inventory.js';
import { buildMigrationPlan } from '../../scripts/migration/plan.js';

const rows: AuditRows = {
  vehicles: [],
  companyDetails: [],
  drivers: [],
  orders: [],
  materials: [],
  receipts: [],
  companyIds: [],
  mechanicIds: [],
  users: [],
  departments: [],
  compliance: [
    {
      id: '3',
      table: 'insurance',
      vehicleId: '1',
      start: '2026-01-01',
      end: '2027-01-01',
      createdAt: '2026-01-01 00:00:00',
      updatedAt: '2026-01-01 00:00:00',
      voided: false,
      userId: null,
    },
  ],
};
const { inventory } = summarizeInventory({
  vehicles: [
    { id: '1', ownership: 2, detailCount: 1, missingCategory: 0 },
    { id: '2', ownership: 1, detailCount: 0, missingCategory: 0 },
  ],
  insurance: [{ id: '3', vehicleId: '1', missingDocument: 0, voided: 0 }],
  registration: [],
  drivers: [],
  job_orders: [],
  job_order_materials: [],
  jo_receipt: [],
});
const input = {
  rows,
  inventory,
  metrics: auditSource({ ...rows, compliance: [] }, '2026-12-02'),
  sourceFingerprint: 'source',
  configurationFingerprint: 'config',
  resolutionFingerprint: 'resolutions',
  resolutions: { accepted: 0, pending: 0, issues: [] },
  anomalies: [],
  files: null,
  target: { status: 'NOT_CONFIGURED' as const },
};

describe('migration plan', () => {
  it('keeps a source-only plan blocked and preserves deferred disposition and determinism', () => {
    const first = buildMigrationPlan(input);
    expect(first.status).toBe('BLOCKED');
    expect(first.blockers).toContain('TARGET_NOT_VERIFIED');
    expect(
      first.dispositions.map(({ legacyId, disposition }) => [
        legacyId,
        disposition,
      ]),
    ).toEqual([
      ['2', 'DEFERRED_BY_SCOPE'],
      ['1', 'BLOCKED'],
      ['3', 'BLOCKED'],
    ]);
    expect(buildMigrationPlan(input)).toEqual(first);
    expect(
      buildMigrationPlan({ ...input, sourceFingerprint: 'changed' })
        .planFingerprint,
    ).not.toBe(first.planFingerprint);
  });

  it('keeps a natural-key match provisional and blocks its children', () => {
    const target = {
      status: 'CHECKED' as const,
      fingerprint: 'target',
      vehicleCount: 1,
      missingTables: [],
      missingConstraints: [],
      unreadableTables: [],
      counters: [],
      matches: [
        {
          sourceTable: 'vehicles' as const,
          legacyId: '1',
          targetId: 'fixture-target',
          kind: 'NATURAL_KEY' as const,
          differences: ['brand'],
        },
      ],
    };
    const result = buildMigrationPlan({
      ...input,
      target,
    });
    expect(result.dispositions[1]?.disposition).toBe('MATCH_CANDIDATE');
    if (result.target.status !== 'CHECKED')
      throw new Error('Expected a checked target fixture.');
    expect(result.target.matches[0]?.differences).toEqual(['brand']);
    const changedReview = buildMigrationPlan({
      ...input,
      target: {
        ...target,
        matches: target.matches.map((match) => ({
          ...match,
          differences: ['model'],
        })),
      },
    });
    expect(changedReview.planFingerprint).not.toBe(result.planFingerprint);
    expect(result.dispositions[2]).toMatchObject({
      disposition: 'BLOCKED',
      reasons: ['MATCHED_PARENT_CHILD_MERGE_REQUIRES_REVIEW'],
    });
  });
});
