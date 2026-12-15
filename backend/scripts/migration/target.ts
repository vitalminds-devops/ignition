import { Prisma } from '#src/generated/prisma/client.js';
import { createPrismaClient } from '#src/prisma/prisma-client.js';
import { InspectionError } from './config.js';
import type { MigrationConfig } from './config.js';

const REQUIRED_TABLES = [
  'vehicles',
  'drivers',
  'compliance_periods',
  'job_orders',
  'job_order_materials',
  'job_order_receipts',
  'files',
  'users',
  'lookup_values',
  'mechanics',
  'document_counters',
];
const REQUIRED_CONSTRAINTS = [
  ['vehicles', 'vehicles_company_fields'],
  ['drivers', 'drivers_license_dates_ordered'],
  ['compliance_periods', 'compliance_periods_void_fields'],
  ['compliance_periods', 'compliance_periods_no_overlap'],
  ['users', 'users_driver_link_matches_role'],
  ['job_orders', 'job_orders_source_checklist_id_fkey'],
];

async function readCatalog(tx: Prisma.TransactionClient, schema: string) {
  // Prisma models do not expose deployed CHECKs, exclusions, triggers or grants.
  const [tables, columns, constraints, indexes, triggers, enums] =
    await Promise.all([
      tx.$queryRaw<
        {
          name: string;
          hasRowSecurity: boolean;
          canSelect: boolean;
          canInsert: boolean;
          canUpdate: boolean;
          canDelete: boolean;
        }[]
      >`
      SELECT c.relname AS name, c.relrowsecurity AS "hasRowSecurity", has_table_privilege(c.oid, 'SELECT') AS "canSelect",
        has_table_privilege(c.oid, 'INSERT') AS "canInsert",
        has_table_privilege(c.oid, 'UPDATE') AS "canUpdate",
        has_table_privilege(c.oid, 'DELETE') AS "canDelete"
      FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = ${schema} AND c.relkind IN ('r', 'p') ORDER BY c.relname`,
      tx.$queryRaw<
        {
          tableName: string;
          columnName: string;
          type: string;
          nullable: boolean;
        }[]
      >`
      SELECT c.relname AS "tableName", a.attname AS "columnName",
        pg_catalog.format_type(a.atttypid, a.atttypmod) AS type, NOT a.attnotnull AS nullable
      FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = ${schema} AND c.relkind IN ('r', 'p') AND a.attnum > 0 AND NOT a.attisdropped
      ORDER BY c.relname, a.attnum`,
      tx.$queryRaw<
        {
          tableName: string;
          name: string;
          kind: string;
          definition: string;
          validated: boolean;
        }[]
      >`
      SELECT t.relname AS "tableName", c.conname AS name, c.contype::text AS kind,
        pg_catalog.pg_get_constraintdef(c.oid) AS definition, c.convalidated AS validated
      FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class t ON t.oid = c.conrelid
      JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
      WHERE n.nspname = ${schema} ORDER BY t.relname, c.conname`,
      tx.$queryRaw`
      SELECT tablename AS "tableName", indexname AS name, indexdef AS definition
      FROM pg_catalog.pg_indexes WHERE schemaname = ${schema} ORDER BY tablename, indexname`,
      tx.$queryRaw`
      SELECT c.relname AS "tableName", t.tgname AS name, pg_catalog.pg_get_triggerdef(t.oid) AS definition
      FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = ${schema} AND NOT t.tgisinternal ORDER BY c.relname, t.tgname`,
      tx.$queryRaw`
      SELECT t.typname AS name, e.enumlabel AS value FROM pg_catalog.pg_enum e
      JOIN pg_catalog.pg_type t ON t.oid = e.enumtypid
      JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
      WHERE n.nspname = ${schema} ORDER BY t.typname, e.enumsortorder`,
    ]);
  return { tables, columns, constraints, indexes, triggers, enums };
}

async function inspectTargetSchema(
  tx: Prisma.TransactionClient,
  config: MigrationConfig['target'],
) {
  const identities = await tx.$queryRaw<
    {
      databaseName: string;
      schemaName: string;
      version: string;
      roleName: string;
    }[]
  >`SELECT current_database() AS "databaseName", current_schema() AS "schemaName",
        version() AS version, current_user AS "roleName"`;
  const identity = identities.at(0);
  if (
    identity?.databaseName !== config.database ||
    identity.schemaName !== config.schema
  ) {
    throw new InspectionError(
      'The target connection did not select the configured database and schema.',
      1,
    );
  }
  const catalog = await readCatalog(tx, config.schema);
  const missingTables = REQUIRED_TABLES.filter(
    (name) => !catalog.tables.some((table) => table.name === name),
  );
  const missingConstraints = REQUIRED_CONSTRAINTS.filter(
    ([table, name]) =>
      !catalog.constraints.some(
        (constraint) =>
          constraint.tableName === table &&
          constraint.name === name &&
          constraint.validated,
      ),
  ).map(([table, name]) => `${table}.${name}`);
  if (
    !catalog.columns.some(
      ({ tableName, columnName, nullable }) =>
        tableName === 'drivers' &&
        columnName === 'license_issued_on' &&
        nullable,
    )
  )
    missingConstraints.push('drivers.license_issued_on must allow null');
  const vehicleTable = catalog.tables.find(
    (table) => table.name === 'vehicles',
  );
  const vehicleCount =
    vehicleTable?.canSelect && !vehicleTable.hasRowSecurity
      ? await tx.vehicle.count()
      : null;
  return {
    identity,
    ...catalog,
    missingTables,
    missingConstraints,
    vehicleCount,
  };
}

export async function withTargetInspection<T>(
  config: MigrationConfig['target'],
  use: (
    tx: Prisma.TransactionClient,
    inspection: Awaited<ReturnType<typeof inspectTargetSchema>>,
  ) => T | Promise<T>,
): Promise<T> {
  const prisma = createPrismaClient(config.url);
  try {
    return await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        return await use(tx, await inspectTargetSchema(tx, config));
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        timeout: 15_000,
      },
    );
  } catch (error) {
    if (error instanceof InspectionError) throw error;
    throw new InspectionError(
      'Target inspection failed. Check the local PostgreSQL service, schema and reader settings.',
    );
  } finally {
    await prisma.$disconnect();
  }
}

export function inspectTarget(
  config: MigrationConfig['target'],
): ReturnType<typeof inspectTargetSchema> {
  return withTargetInspection(config, (_tx, inspection) => inspection);
}
