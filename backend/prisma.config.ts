import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

// Prisma 7 doesn't read env files itself. Local machines keep settings in .env.local
// (or .env); servers pass real env vars and have neither file. loadEnvFile never
// overrides a variable that is already set, so real env vars win, then .env.local.
for (const file of ['.env.local', '.env'])
  if (existsSync(file)) process.loadEnvFile(file);

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  datasource: { url: process.env.MIGRATION_DATABASE_URL },
});
