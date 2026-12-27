import { defineConfig } from 'vitest/config';
import unitConfig from './vitest.config.js';
import { loadRootEnv } from '../scripts/root-env.mjs';

loadRootEnv([
  'TEST_DATABASE_URL',
  'TEST_MIGRATION_DATABASE_URL',
  'MAILPIT_URL',
  'MAILPIT_SMTP_HOST',
  'MAILPIT_SMTP_PORT',
]);

export default defineConfig({
  ...unitConfig,
  test: {
    include: ['test/**/*.e2e-spec.ts'],
    setupFiles: ['test/setup-env.ts'],
    // Long specs send many requests and pass the 5 s default on slow CI runners.
    testTimeout: 20_000,
  },
});
