import { describe, expect, it } from 'vitest';
import {
  destinationId,
  historicalTimestamp,
  rehearsalLookupName,
  resolveBusinessId,
  sourceTimestamp,
  sourceTimestamps,
} from '../../scripts/migration/rehearsal-mapping.js';
import {
  readCommittedMatches,
  readDevelopmentWriter,
  readRehearsalTarget,
} from '../../scripts/migration/rehearsal.js';
import { fromDay, toDay } from '../../src/compliance/compliance-view.js';

describe('disposable rehearsal', () => {
  it('bounds generated lookup keys using the effective source name', () => {
    const source = 'vehicle_companies.name (42)';
    const name = 'İ'.repeat(50);
    expect(rehearsalLookupName('  ' + name + '  ', source)).toEqual({
      name,
      nameKey: name.toLowerCase(),
    });
    expect(() => rehearsalLookupName(name + 'x', source)).toThrow(source);
    expect(() => rehearsalLookupName('A\0B', source)).toThrow(source);
  });
  const reader = {
    url: 'postgresql://reader:example@127.0.0.1:55432/vms_migration_rehearsal?schema=public',
    database: 'vms_migration_rehearsal',
    schema: 'public',
  };
  const settings = {
    LEGACY_DATABASE_NAME: 'vms_snapshot',
    LEGACY_DATABASE_USER: 'migration_reader',
    LEGACY_DATABASE_PASSWORD: 'example',
    MIGRATION_ALLOW_WRITE: 'true',
    MIGRATION_REHEARSAL_DATABASE_URL: reader.url.replace(
      '/reader:',
      '/writer:',
    ),
  };

  it('requires explicit write authorization and a separate writer on the same local database', () => {
    expect(readRehearsalTarget(settings, reader).database).toBe(
      reader.database,
    );
    expect(() =>
      readRehearsalTarget(
        { ...settings, MIGRATION_ALLOW_WRITE: 'false' },
        reader,
      ),
    ).toThrow('MIGRATION_ALLOW_WRITE');
    for (const url of [
      reader.url,
      settings.MIGRATION_REHEARSAL_DATABASE_URL.replace(':55432/', ':5432/'),
      settings.MIGRATION_REHEARSAL_DATABASE_URL.replace(
        '/vms_migration_rehearsal?',
        '/vms?',
      ),
      settings.MIGRATION_REHEARSAL_DATABASE_URL.replace(
        '127.0.0.1',
        'example.com',
      ),
    ])
      expect(() =>
        readRehearsalTarget(
          { ...settings, MIGRATION_REHEARSAL_DATABASE_URL: url },
          reader,
        ),
      ).toThrow();
  });

  it('keeps deterministic identities distinct across tables and attachment sides', () => {
    const key = 'drivers:42';
    expect(destinationId(key)).toBe(destinationId(key));
    expect(destinationId(key)).toMatch(
      /^[a-f0-9]{8}-[a-f0-9]{4}-8[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
    );
    expect(
      new Set(
        [
          key,
          'insurance:42',
          'file:drivers:42:licenseFront',
          'file:drivers:42:licenseBack',
        ].map(destinationId),
      ).size,
    ).toBe(4);
  });

  it('reuses only explicitly approved natural-key target IDs', () => {
    const approved = new Map([['vehicles:42', 'target-vehicle-id']]);
    expect(resolveBusinessId('vehicles', '42', approved)).toBe(
      'target-vehicle-id',
    );
    expect(resolveBusinessId('drivers', '42', approved)).toBe(
      destinationId('drivers:42'),
    );
  });

  it('loads committed match snapshots for retries and accepts older empty summaries', () => {
    const match = {
      sourceTable: 'vehicles',
      legacyId: '42',
      targetId: '6c5b2d7f-4ae5-4e9d-8c25-8edb04f420d0',
      identityValue: 'ABC123',
      targetSnapshotFingerprint: 'a'.repeat(64),
    };
    expect(readCommittedMatches({ matchedSnapshots: [match] })).toEqual([
      match,
    ]);
    expect(readCommittedMatches({})).toEqual([]);
    expect(() => readCommittedMatches({ matchedSnapshots: [{}] })).toThrow(
      'invalid matched-record verification data',
    );
  });

  it('allows only a dedicated writer for the same local development database', () => {
    const dev = {
      ...reader,
      database: 'vms_dev',
      url: reader.url.replace('/vms_migration_rehearsal?', '/vms_dev?'),
    };
    const writerUrl = dev.url.replace('/reader:', '/vms_dev_migration_writer:');
    const env = { ...settings, MIGRATION_DEVELOPMENT_DATABASE_URL: writerUrl };
    expect(readDevelopmentWriter(env, dev)).toMatchObject({
      database: 'vms_dev',
      schema: 'public',
    });
    expect(() => readDevelopmentWriter(env, reader)).toThrow();
    expect(() =>
      readDevelopmentWriter({ ...env, MIGRATION_ALLOW_WRITE: 'false' }, dev),
    ).toThrow();
    for (const url of [
      dev.url,
      writerUrl.replace('55432', '5432'),
      writerUrl.replace('public', 'alternate'),
      writerUrl.replace('vms_dev?', 'vms_production?'),
    ])
      expect(() =>
        readDevelopmentWriter(
          { ...env, MIGRATION_DEVELOPMENT_DATABASE_URL: url },
          dev,
        ),
      ).toThrow();
  });

  it('converts Manila DATETIME separately from UTC-session TIMESTAMP and rejects invalid values', () => {
    expect(
      historicalTimestamp(
        '2026-12-01 08:37:12.123',
        'Asia/Manila',
      ).toISOString(),
    ).toBe('2026-12-01T00:37:12.123Z');
    expect(
      historicalTimestamp('2026-12-01 08:37:12', 'UTC').toISOString(),
    ).toBe('2026-12-01T08:37:12.000Z');
    for (const value of [
      '0000-00-00 00:00:00',
      '2026-02-30 01:00:00',
      '2026-12-01 24:00:00',
    ])
      expect(() => historicalTimestamp(value, 'UTC')).toThrow();
  });

  it('uses each source column type for vehicles, job orders, and receipts', () => {
    const columnTypes = new Map([
      ['vehicles.created_at', 'datetime'],
      ['job_orders.created_at', 'datetime'],
      ['jo_receipt.created_at', 'timestamp'],
    ]);

    expect(
      sourceTimestamp(
        'vehicles',
        'created_at',
        '2025-03-25 22:38:32',
        columnTypes,
        'Asia/Manila',
      ).toISOString(),
    ).toBe('2025-03-25T14:38:32.000Z');
    expect(
      sourceTimestamp(
        'job_orders',
        'created_at',
        '2025-03-25 22:38:32',
        columnTypes,
        'Asia/Manila',
      ).toISOString(),
    ).toBe('2025-03-25T14:38:32.000Z');
    expect(
      sourceTimestamp(
        'jo_receipt',
        'created_at',
        '2025-03-25 22:38:32',
        columnTypes,
        'Asia/Manila',
      ).toISOString(),
    ).toBe('2025-03-25T22:38:32.000Z');
  });

  it('uses created time when source update time is missing and preserves date-only days', () => {
    const columnTypes = new Map([
      ['job_orders.created_at', 'datetime'],
      ['job_orders.updated_at', 'datetime'],
    ]);
    const mapped = sourceTimestamps(
      'job_orders',
      { createdAt: '2025-03-25 22:38:32', updatedAt: null },
      columnTypes,
      'Asia/Manila',
    );

    expect(mapped.updatedAt.toISOString()).toBe(mapped.createdAt.toISOString());
    expect(toDay(fromDay('2025-03-25'))).toBe('2025-03-25');
  });
});
