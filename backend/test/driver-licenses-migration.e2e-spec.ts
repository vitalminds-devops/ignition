import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { setupSchemaBefore } from './setup-database.js';

const MIGRATION = '20261223000000_add_driver_licenses';
let client: Client;
let applyMigration: () => Promise<void>;
let cleanup: () => Promise<void>;

beforeAll(async () => {
  ({ client, applyMigration, cleanup } = await setupSchemaBefore(MIGRATION));
});

afterAll(async () => {
  await cleanup();
});

async function insertFile(uploaderId: string): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO files (id, category, storage_key, original_name, mime_type, size_bytes, uploaded_by_id, updated_at)
     VALUES ($1, 'LICENSE_IMAGE', $2, 'license.png', 'image/png', 10, $3, now())`,
    [id, `LICENSE_IMAGE/${id}.png`, uploaderId],
  );
  return id;
}

async function insertDriver(
  expiresOn: string,
  images: { front: string | null; back: string | null },
): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO drivers (id, first_name, last_name, birthdate, contact_number, license_number, license_key,
       license_type, license_expires_on, license_front_file_id, license_back_file_id, created_at, updated_at)
     VALUES ($1, 'Test', 'Driver', '1990-01-15', '+639171234567', $2, $2, 'PROFESSIONAL', $3, $4, $5,
       '2025-03-01T00:00:00Z', now())`,
    [id, `M-${id.slice(0, 8)}`, expiresOn, images.front, images.back],
  );
  return id;
}

it('turns each existing driver expiry and images into their first license entry (TC-DB-03)', async () => {
  const uploaderId = randomUUID();
  await client.query(
    `INSERT INTO users (id, username, password_hash, first_name, last_name, role, updated_at)
     VALUES ($1, $2, 'x', 'Fleet', 'Officer', 'FLEET_OFFICER', now())`,
    [uploaderId, `migration-${uploaderId.slice(0, 8)}`],
  );
  const front = await insertFile(uploaderId);
  const back = await insertFile(uploaderId);
  const withImages = await insertDriver('2030-05-01', { front, back });
  const anonymized = await insertDriver('2027-01-01', {
    front: null,
    back: null,
  });

  await applyMigration();

  const { rows } = await client.query<{
    driver_id: string;
    expires_on: string;
    front_file_id: string | null;
    back_file_id: string | null;
    created_by_id: string | null;
    voided_at: Date | null;
    created_at: Date;
  }>(
    `SELECT driver_id, to_char(expires_on, 'YYYY-MM-DD') AS expires_on, front_file_id, back_file_id,
       created_by_id, voided_at, created_at
     FROM driver_licenses ORDER BY expires_on DESC`,
  );
  expect(rows).toEqual([
    {
      driver_id: withImages,
      expires_on: '2030-05-01',
      front_file_id: front,
      back_file_id: back,
      created_by_id: null,
      voided_at: null,
      created_at: new Date('2025-03-01T00:00:00Z'),
    },
    expect.objectContaining({
      driver_id: anonymized,
      expires_on: '2027-01-01',
      front_file_id: null,
      back_file_id: null,
    }),
  ]);
  const columns = await client.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = 'drivers' AND column_name LIKE 'license_%_file_id'`,
  );
  expect(columns.rows).toEqual([]);
});
