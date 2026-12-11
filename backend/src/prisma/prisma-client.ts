import { PrismaPg } from '@prisma/adapter-pg';
import { createCaslExtension } from '#src/authz/casl-prisma.js';
import { PrismaClient } from '#src/generated/prisma/client.js';

export function postgresSessionOptions(schema?: string): string {
  return [schema ? `-c search_path=${schema}` : null, '-c timezone=UTC']
    .filter((option): option is string => option !== null)
    .join(' ');
}

export function createPrismaClient(url: string): PrismaClient {
  const schema = new URL(url).searchParams.get('schema') ?? undefined;
  if (schema !== undefined && !/^[a-z_][a-z0-9_]*$/i.test(schema)) {
    throw new Error('Invalid PostgreSQL schema name');
  }
  const client = new PrismaClient({
    adapter: new PrismaPg(
      {
        connectionString: url,
        connectionTimeoutMillis: 2_000,
        statement_timeout: 5_000,
        options: postgresSessionOptions(schema),
      },
      { schema },
    ),
  });
  return createCaslExtension()(client);
}
