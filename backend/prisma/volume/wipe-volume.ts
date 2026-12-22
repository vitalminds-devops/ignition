import type { Client } from 'pg';
import { LOAD_TAGS } from './volume-tags.js';

const { username, plate, license, name, storageKey } = LOAD_TAGS;

// Raw SQL: deleting hundreds of thousands of tagged rows across tables in one
// transaction is not something the Prisma query API does well. Values are fixed prefixes.
const STATEMENTS: Array<[sql: string, prefix?: string]> = [
  [
    `CREATE TEMP TABLE lt_users ON COMMIT DROP AS SELECT id FROM users WHERE starts_with(username, $1)`,
    username,
  ],
  [
    `CREATE TEMP TABLE lt_vehicles ON COMMIT DROP AS SELECT id FROM vehicles WHERE starts_with(plate_number, $1)`,
    plate,
  ],
  [
    `CREATE TEMP TABLE lt_drivers ON COMMIT DROP AS SELECT id FROM drivers WHERE starts_with(license_number, $1)`,
    license,
  ],
  [
    `CREATE TEMP TABLE lt_lookups ON COMMIT DROP AS SELECT id FROM lookup_values WHERE starts_with(name, $1)`,
    name,
  ],
  [
    `CREATE TEMP TABLE lt_parts ON COMMIT DROP AS SELECT id FROM spare_parts WHERE starts_with(name, $1)`,
    name,
  ],
  [
    `DELETE FROM stock_movements WHERE spare_part_id IN (SELECT id FROM lt_parts)
     OR vehicle_id IN (SELECT id FROM lt_vehicles) OR created_by_id IN (SELECT id FROM lt_users)`,
  ],
  [`DELETE FROM job_orders WHERE vehicle_id IN (SELECT id FROM lt_vehicles)`],
  [`DELETE FROM checklists WHERE vehicle_id IN (SELECT id FROM lt_vehicles)`],
  [`DELETE FROM car_washes WHERE vehicle_id IN (SELECT id FROM lt_vehicles)`],
  [
    `DELETE FROM fuel_entries WHERE vehicle_id IN (SELECT id FROM lt_vehicles)
     OR container_id IN (SELECT id FROM lt_lookups)`,
  ],
  [
    `DELETE FROM assignments WHERE vehicle_id IN (SELECT id FROM lt_vehicles)
     OR driver_id IN (SELECT id FROM lt_drivers)`,
  ],
  [
    `DELETE FROM driver_licenses WHERE driver_id IN (SELECT id FROM lt_drivers)`,
  ],
  [
    `DELETE FROM compliance_periods WHERE vehicle_id IN (SELECT id FROM lt_vehicles)`,
  ],
  [
    `DELETE FROM audit_logs WHERE actor_id IN (SELECT id FROM lt_users)
     OR entity_id IN (SELECT id FROM lt_vehicles)`,
  ],
  // After the records that reference files, before the users who uploaded them.
  [`DELETE FROM files WHERE starts_with(storage_key, $1)`, storageKey],
  [`DELETE FROM users WHERE id IN (SELECT id FROM lt_users)`],
  [`DELETE FROM drivers WHERE id IN (SELECT id FROM lt_drivers)`],
  [`DELETE FROM vehicles WHERE id IN (SELECT id FROM lt_vehicles)`],
  [`DELETE FROM spare_parts WHERE id IN (SELECT id FROM lt_parts)`],
  [`DELETE FROM vendors WHERE starts_with(name, $1)`, name],
  [`DELETE FROM mechanics WHERE starts_with(first_name, $1)`, name],
  [`DELETE FROM lookup_values WHERE id IN (SELECT id FROM lt_lookups)`],
];

/** Deletes every tagged load-test row in one transaction; untagged data stays. */
export async function wipeVolumeData(client: Client): Promise<void> {
  await client.query('BEGIN');
  try {
    for (const [sql, prefix] of STATEMENTS) {
      // In order: later deletes depend on earlier ones and on the temp tables.
      await client.query(sql, prefix === undefined ? [] : [prefix]);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}
