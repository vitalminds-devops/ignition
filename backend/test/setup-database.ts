import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { Client } from 'pg';

export async function setupTestDatabase(): Promise<{
  url: string;
  cleanup: () => Promise<void>;
}> {
  const runtime = readTestUrl('TEST_DATABASE_URL');
  const owner = readTestUrl('TEST_MIGRATION_DATABASE_URL');
  if (
    runtime.host !== owner.host ||
    runtime.username !== 'vms_app' ||
    owner.username === 'vms_app'
  ) {
    throw new Error(
      'Test URLs must use the same PostgreSQL instance with separate runtime and owner roles.',
    );
  }

  // This identifier only contains a fixed prefix and hex from randomUUID.
  const schema = `"suite_${randomUUID().replaceAll('-', '')}"`;
  const connection = new Client({
    connectionString: owner.href,
    connectionTimeoutMillis: 3_000,
  });
  await connection.connect();
  try {
    await connection.query('BEGIN');
    await connection.query(`CREATE SCHEMA ${schema}`);
    await connection.query(`SET LOCAL search_path TO ${schema}, pg_catalog`);
    await applyMigrations(connection);
    await connection.query('COMMIT');
  } catch (error) {
    await connection.query('ROLLBACK');
    await connection.end();
    throw error;
  }

  runtime.searchParams.set('schema', schema.slice(1, -1));
  return {
    url: runtime.href,
    cleanup: async () => {
      try {
        await connection.query(`DROP SCHEMA ${schema} CASCADE`);
      } finally {
        await connection.end();
      }
    },
  };
}

export function getTestDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('The test database has not been configured.');
  return url;
}

function readTestUrl(
  name: 'TEST_DATABASE_URL' | 'TEST_MIGRATION_DATABASE_URL',
): URL {
  const value = process.env[name];
  const url = value ? URL.parse(value) : null;
  if (
    !url ||
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.pathname !== '/vms_test' ||
    url.search ||
    url.hash ||
    !url.username
  ) {
    throw new Error(
      `Set ${name} to a loopback PostgreSQL URL for the dedicated vms_test database.`,
    );
  }
  return url;
}

async function applyMigrations(connection: Client): Promise<void> {
  const migrations = new URL('../prisma/migrations/', import.meta.url);
  const entries = await readdir(migrations, { withFileTypes: true });
  for (const name of entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()) {
    const sql = await readFile(
      new URL(`${name}/migration.sql`, migrations),
      'utf8',
    );
    await connection.query(sql);
  }
}
