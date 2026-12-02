import { describe, expect, it } from 'vitest';
import {
  createResolutionTemplate,
  fingerprintRow,
  validateResolutions,
} from '../../scripts/migration/resolutions.js';
import type { Anomaly } from '../../scripts/migration/inventory.js';

const finding: Anomaly = {
  sourceTable: 'drivers',
  legacyId: '17',
  code: 'INVALID_CALENDAR_DATE',
  field: 'licenseIssuedOn',
  message: 'Review the date.',
  severity: 'ERROR',
  blocking: true,
  resolutionRequired: true,
};
const fingerprint = fingerprintRow({ id: '17', issueDate: '0000-00-00' });
const template = createResolutionTemplate(
  [finding],
  new Map([['drivers:17', fingerprint]]),
);
const approval = {
  ...template.resolutions[0],
  status: 'APPROVED',
  approvedValue: '2024-01-02',
  reason: 'Checked the original document.',
  evidenceReference: 'Local document A',
  approvedBy: 'Fixture reviewer',
  approvedAt: '2026-12-02T01:00:00Z',
};

describe('resolution intake', () => {
  it('fingerprints flat source rows consistently regardless of column order', () => {
    expect(fingerprintRow({ issueDate: '0000-00-00', id: '17' })).toBe(
      fingerprint,
    );
    expect(fingerprintRow({ id: '17', issueDate: '2024-01-02' })).not.toBe(
      fingerprint,
    );
  });

  it('leaves all findings pending by default', () => {
    expect(template.resolutions).toEqual([
      expect.objectContaining({
        status: 'PENDING',
        approvedValue: null,
        sourceFingerprint: fingerprint,
      }),
    ]);
    expect(validateResolutions(template, template)).toMatchObject({
      accepted: 0,
      pending: 1,
      issues: [],
    });
  });

  it('accepts an approval with complete evidence and emits no replacement values', () => {
    const report = validateResolutions(template, {
      version: 1,
      resolutions: [approval],
    });
    expect(report).toMatchObject({ accepted: 1, pending: 0, issues: [] });
    expect(JSON.stringify(report)).not.toContain('2024-01-02');
  });

  it('rejects stale, duplicate, orphaned and wrong-type approvals', () => {
    const report = validateResolutions(template, {
      version: 1,
      resolutions: [
        {
          ...approval,
          sourceFingerprint: fingerprintRow({ id: '17', issueDate: 'old' }),
        },
        approval,
        { ...approval, legacyId: '19' },
        { ...approval, code: 'LICENSE_TYPE_UNKNOWN', field: 'licenseType' },
      ],
    });
    expect(report.accepted).toBe(0);
    expect(report.issues.map((issue) => issue.code)).toEqual([
      'STALE_FINGERPRINT',
      'DUPLICATE_DECISION',
      'UNKNOWN_FINDING',
      'UNKNOWN_FINDING',
    ]);
    expect(
      validateResolutions(template, {
        version: 1,
        resolutions: [{ ...approval, approvedValue: '2024-02-30' }],
      }).issues[0]?.code,
    ).toBe('INVALID_APPROVED_VALUE');
  });

  it('rejects an approval without complete metadata and redacts submitted contents', () => {
    const report = validateResolutions(template, {
      version: 1,
      resolutions: [{ ...approval, evidenceReference: null }],
    });
    expect(report).toMatchObject({
      accepted: 0,
      pending: 1,
      issues: [expect.objectContaining({ code: 'INVALID_RESOLUTION_FILE' })],
    });
    expect(JSON.stringify(report)).not.toContain('Fixture reviewer');
  });
});
