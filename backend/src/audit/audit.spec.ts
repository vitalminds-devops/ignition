import { describe, expect, it } from 'vitest';
import { buildAuditDiff, sanitizeAuditRecord } from './audit-diff.js';
import { formatHistoryEntry } from './history.js';

describe('TC-40.4 audit changes', () => {
  it('records additions and removals, skipping equivalent objects', () => {
    expect(
      buildAuditDiff(
        { old: 'old value', same: { a: 1, b: 2 }, status: 'OPEN' },
        { added: 'new value', same: { b: 2, a: 1 }, status: 'CLOSED' },
      ),
    ).toEqual({
      old: { from: 'old value', to: null },
      added: { from: null, to: 'new value' },
      status: { from: 'OPEN', to: 'CLOSED' },
    });
  });

  it('masks known personal fields and detects changes when the suffix remains the same', () => {
    expect(
      buildAuditDiff(
        {
          contactNumber: 'fixture-A-1234',
          licenseNumber: 'X',
          birthdate: new Date('2000-01-15T00:00:00Z'),
        },
        { contactNumber: 'fixture-B-1234', licenseNumber: 'example-7654' },
      ),
    ).toEqual({
      contactNumber: { from: '••••1234', to: '••••1234' },
      licenseNumber: { from: '••••', to: '••••7654' },
      birthdate: { from: '••••000Z', to: null },
    });
  });

  it('omits secrets at all depths and masks nested personal fields', () => {
    expect(buildAuditDiff({}, { passwordHash: 'placeholder' })).toEqual({});
    expect(
      sanitizeAuditRecord({
        authorization: 'placeholder',
        filters: [
          {
            email: 'example@domain.test',
            csrf_token: 'placeholder',
            value: 'ACTIVE',
          },
        ],
      }),
    ).toEqual({ filters: [{ email: '••••test', value: 'ACTIVE' }] });
  });

  it('formats a history item with the actor, changes, and a plain description', () => {
    const row = {
      id: 'fixture-id',
      action: 'vehicle.updated',
      entityType: 'Vehicle',
      changes: { model: { from: 'L300', to: 'L300 FB' } },
      createdAt: new Date('2026-11-24T00:00:00Z'),
    };
    expect(formatHistoryEntry(row, null)).toEqual({
      id: row.id,
      action: row.action,
      actor: null,
      description: 'Changed model from L300 to L300 FB',
      changes: [{ field: 'model', from: 'L300', to: 'L300 FB' }],
      createdAt: '2026-11-24T00:00:00.000Z',
    });
  });
});

it('masks personal vehicle owner names in audit changes', () => {
  expect(
    buildAuditDiff(
      { ownerFirstName: 'Example', ownerLastName: 'Owner' },
      { ownerFirstName: 'Sample', ownerLastName: 'Holder' },
    ),
  ).toEqual({
    ownerFirstName: { from: '••••mple', to: '••••mple' },
    ownerLastName: { from: '••••wner', to: '••••lder' },
  });
});
