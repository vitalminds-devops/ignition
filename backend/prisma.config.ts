import { defineConfig } from 'prisma/config';
import { loadRootEnv } from '../scripts/root-env.mjs';

loadRootEnv(['MIGRATION_DATABASE_URL']);

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  datasource: { url: process.env.MIGRATION_DATABASE_URL },
});
