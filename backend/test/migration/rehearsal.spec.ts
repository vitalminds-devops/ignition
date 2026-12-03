import { describe, expect, it } from 'vitest';
import {
  destinationId,
  historicalTimestamp,
} from '../../scripts/migration/rehearsal-mapping.js';
import { readRehearsalTarget } from '../../scripts/migration/rehearsal.js';

describe('disposable rehearsal', () => {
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
});
