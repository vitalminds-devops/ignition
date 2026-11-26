import { PrismaPg } from '@prisma/adapter-pg';
import { createCaslExtension } from '#src/authz/casl-prisma.js';
import { PrismaClient } from '#src/generated/prisma/client.js';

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
        options: schema ? `-c search_path=${schema}` : undefined,
      },
      { schema },
    ),
  });
  return createCaslExtension()(client);
}
