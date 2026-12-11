import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    maxWorkers: Math.min(4, availableParallelism()),
    exclude: [...configDefaults.exclude, 'e2e/**', '.next/**'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
