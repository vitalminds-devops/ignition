import { createConnection } from 'mysql2/promise';
import type { Connection, RowDataPacket } from 'mysql2/promise';
import { InspectionError } from './config.js';
import type { MigrationConfig } from './config.js';
import { BUSINESS_TABLES, summarizeInventory } from './inventory.js';
import type { Snapshot } from './inventory.js';

const REQUIRED_TABLES = [
  ...BUSINESS_TABLES,
  'company_vehicles',
  'vehicle_ownership',
];

function createReader(connection: Connection) {
  return async function read<T>(
    sql: string,
    values: string[][] = [],
  ): Promise<T[]> {
    const [rows] = await connection.query<(T & RowDataPacket)[]>({
      sql,
      timeout: 10_000,
      values,
    });
    return rows;
  };
}

export type LegacyReader = ReturnType<typeof createReader>;

export function hasReadOnlyGrants(grants: string[], database: string): boolean {
  const schema = new RegExp(
    `^GRANT SELECT ON (?:\x60${database}\x60|${database})\\.\\* TO `,
    'i',
  );
  return (
    grants.some((grant) => schema.test(grant)) &&
    grants.every(
      (grant) =>
        !/\bWITH GRANT OPTION\b/i.test(grant) &&
        (/^GRANT USAGE ON \*\.\* TO /i.test(grant) || schema.test(grant)),
    )
  );
}

async function readCatalog(
  read: ReturnType<typeof createReader>,
  database: string,
) {
  const identities = await read<{ databaseName: string; version: string }>(
    'SELECT DATABASE() AS databaseName, VERSION() AS version',
  );
  const identity = identities.at(0);
  if (
    identity?.databaseName !== database ||
    !/mariadb/i.test(identity.version)
  ) {
    throw new InspectionError(
      'The legacy connection did not select the expected MariaDB snapshot.',
      1,
    );
  }
  const tables = await read<{ tableName: string; engine: string | null }>(`
    SELECT TABLE_NAME AS tableName, ENGINE AS engine FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME`);
  const unsupported = REQUIRED_TABLES.filter(
    (name) =>
      !tables.some(
        (table) => table.tableName === name && table.engine === 'InnoDB',
      ),
  );
  if (unsupported.length) {
    throw new InspectionError(
      `Missing or non-InnoDB legacy tables: ${unsupported.join(', ')}`,
      1,
    );
  }
  const columns = await read<{
    tableName: string;
    columnName: string;
    columnType: string;
    nullable: string;
    extra: string;
  }>(`
    SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName, COLUMN_TYPE AS columnType,
      IS_NULLABLE AS nullable, EXTRA AS extra FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME, ORDINAL_POSITION`);
  const primaryKeys = await read<{ tableName: string; columnName: string }>(`
    SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'PRIMARY' ORDER BY TABLE_NAME, ORDINAL_POSITION`);
  const unexpectedPrimaryKeys = REQUIRED_TABLES.filter((name) => {
    const primary = primaryKeys.filter((column) => column.tableName === name);
    return primary.length !== 1 || primary.at(0)?.columnName !== 'id';
  });
  if (unexpectedPrimaryKeys.length) {
    throw new InspectionError(
      `Expected a primary key on id for: ${unexpectedPrimaryKeys.join(', ')}`,
      1,
    );
  }
  const ownership = await read<{ id: number; isExpected: number }>(`
    SELECT id, IF((id = 1 AND LOWER(TRIM(ownership_name)) = 'personal') OR
      (id = 2 AND LOWER(TRIM(ownership_name)) = 'company'), 1, 0) AS isExpected
    FROM vehicle_ownership WHERE id IN (1, 2) ORDER BY id`);
  if (ownership.length !== 2 || ownership.some((row) => row.isExpected !== 1)) {
    throw new InspectionError(
      'The legacy ownership table does not confirm codes 1 and 2.',
      1,
    );
  }
  return { identity, tables, columns, primaryKeys };
}

async function readSnapshot(
  read: ReturnType<typeof createReader>,
): Promise<Snapshot> {
  const vehicles = await read<Snapshot['vehicles'][number]>(`
    SELECT CAST(v.id AS CHAR) AS id, v.ownership_id AS ownership,
      CAST(COUNT(cv.id) AS UNSIGNED) AS detailCount,
      MAX(IF(cv.id IS NOT NULL AND NULLIF(TRIM(cv.category), '') IS NULL, 1, 0)) AS missingCategory
    FROM vehicles v LEFT JOIN company_vehicles cv ON cv.vehicle_id = v.id AND v.ownership_id = 2
    GROUP BY v.id, v.ownership_id ORDER BY v.id`);
  const drivers = await read<Snapshot['drivers'][number]>(`
    SELECT CAST(id AS CHAR) AS id,
      IF(NULLIF(TRIM(license_image_front), '') IS NULL, 1, 0) AS missingFront,
      IF(NULLIF(TRIM(license_image_back), '') IS NULL, 1, 0) AS missingBack,
      IF(license_issued_date IS NULL OR CAST(license_issued_date AS CHAR) REGEXP '(^0000|-00)', 1, 0) AS invalidIssuedDay,
      IF(license_expiration_date IS NULL OR CAST(license_expiration_date AS CHAR) REGEXP '(^0000|-00)', 1, 0) AS invalidExpiryDay,
      IF(license_issued_date > '0000-00-00' AND license_expiration_date > '0000-00-00'
        AND license_expiration_date <= license_issued_date, 1, 0) AS reversedLicenseDates
    FROM drivers ORDER BY drivers.id`);
  const insurance = await read<Snapshot['insurance'][number]>(`
    SELECT CAST(id AS CHAR) AS id, CAST(vehicle_id AS CHAR) AS vehicleId,
      IF(NULLIF(TRIM(insurance_image), '') IS NULL, 1, 0) AS missingDocument,
      IF(deleted_at IS NULL, 0, 1) AS voided FROM insurance ORDER BY insurance.id`);
  const registration = await read<Snapshot['registration'][number]>(`
    SELECT CAST(id AS CHAR) AS id, CAST(vehicle_id AS CHAR) AS vehicleId,
      IF(NULLIF(TRIM(registration_image), '') IS NULL, 1, 0) AS missingDocument,
      IF(deleted_at IS NULL, 0, 1) AS voided FROM registration ORDER BY registration.id`);
  const orders = await read<Snapshot['job_orders'][number]>(`
    SELECT CAST(id AS CHAR) AS id, CAST(vehicle_id AS CHAR) AS vehicleId FROM job_orders ORDER BY job_orders.id`);
  const materials = await read<Snapshot['job_order_materials'][number]>(`
    SELECT CAST(id AS CHAR) AS id, CAST(job_order_id AS CHAR) AS orderId
    FROM job_order_materials ORDER BY job_order_materials.id`);
  const receipts = await read<Snapshot['jo_receipt'][number]>(`
    SELECT CAST(id AS CHAR) AS id, CAST(job_order_id AS CHAR) AS orderId,
      IF(NULLIF(TRIM(file_name), '') IS NULL, 1, 0) AS missingFile FROM jo_receipt ORDER BY jo_receipt.id`);
  return {
    vehicles,
    drivers,
    insurance,
    registration,
    job_orders: orders,
    job_order_materials: materials,
    jo_receipt: receipts,
  };
}

async function inspectSnapshot(read: LegacyReader, database: string) {
  const catalog = await readCatalog(read, database);
  const inventory = summarizeInventory(await readSnapshot(read));
  return { catalog, ...inventory };
}

export async function withLegacySnapshot<T>(
  config: MigrationConfig['legacy'],
  use: (
    read: LegacyReader,
    source: Awaited<ReturnType<typeof inspectSnapshot>>,
  ) => T | Promise<T>,
): Promise<T> {
  try {
    const connection = await createConnection({
      ...config,
      connectTimeout: 3_000,
      dateStrings: true,
      supportBigNumbers: true,
      timezone: 'Z',
    });
    try {
      const read = createReader(connection);
      const grants = (
        await read<Record<string, string>>('SHOW GRANTS')
      ).flatMap((grant) => Object.values(grant));
      if (!hasReadOnlyGrants(grants, config.database)) {
        throw new InspectionError(
          'The legacy account must have only snapshot schema SELECT and account USAGE privileges.',
          2,
        );
      }
      await read('SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ');
      await read("SET SESSION time_zone = '+00:00'");
      await read('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
      return await use(read, await inspectSnapshot(read, config.database));
    } finally {
      // Closing the session discards the read transaction even after a query timeout.
      connection.destroy();
    }
  } catch (error) {
    if (error instanceof InspectionError) throw error;
    throw new InspectionError(
      'Legacy inspection failed. Check the local MariaDB service, snapshot schema and reader settings.',
    );
  }
}

export function inspectLegacy(
  config: MigrationConfig['legacy'],
): ReturnType<typeof inspectSnapshot> {
  return withLegacySnapshot(config, (_read, source) => source);
}
