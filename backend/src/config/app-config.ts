import { registerAs } from '@nestjs/config';
import { isAbsolute } from 'node:path';
import { z } from 'zod';
import { postgresUrlSchema } from './postgres-url.js';

const envSchema = z.object({
  DATABASE_URL: postgresUrlSchema,
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  APP_ORIGIN: z
    .url({ protocol: /^https?$/ })
    .pipe(
      z
        .string()
        .refine(
          (value) => value === new URL(value).origin,
          'Expected an origin without a trailing slash',
        ),
    ),
  UPLOADS_DIR: z
    .string()
    .min(1)
    .refine(isAbsolute, 'Expected an absolute path'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
});

export function validateEnv(
  input: Record<string, unknown>,
): z.infer<typeof envSchema> {
  const result = envSchema.safeParse(input);
  if (!result.success) {
    const fields = result.error.issues.map(({ path }) => path.join('.'));
    throw new Error(`Invalid environment settings: ${fields.join(', ')}`);
  }
  return result.data;
}

export const appConfig = registerAs('app', () => {
  const env = validateEnv(process.env);
  return {
    databaseUrl: env.DATABASE_URL,
    mode: env.NODE_ENV,
    origin: env.APP_ORIGIN,
    uploadsDir: env.UPLOADS_DIR,
    logLevel: env.NODE_ENV === 'production' ? 'info' : env.LOG_LEVEL,
  };
});
