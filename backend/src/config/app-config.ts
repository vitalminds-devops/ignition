import { registerAs } from '@nestjs/config';
import { isAbsolute } from 'node:path';
import { z } from 'zod';
import { postgresUrlSchema } from './postgres-url.js';

const envSchema = z.object({
  DATABASE_URL: postgresUrlSchema,
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  SESSION_COOKIE_NAME: z
    .string()
    .regex(/^[a-zA-Z0-9_-]+$/)
    .default('vms_session'),
  SESSION_IDLE_HOURS: z.coerce.number().int().positive().default(12),
  SESSION_MAX_DAYS: z.coerce.number().int().positive().default(7),
  TRUST_PROXY_HOPS: z.enum(['0', '1']).default('0').transform(Number),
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
    port: env.PORT,
    sessionCookieName: env.SESSION_COOKIE_NAME,
    sessionIdleHours: env.SESSION_IDLE_HOURS,
    sessionMaxDays: env.SESSION_MAX_DAYS,
    trustProxyHops: env.TRUST_PROXY_HOPS,
    mode: env.NODE_ENV,
    origin: env.APP_ORIGIN,
    uploadsDir: env.UPLOADS_DIR,
    logLevel: env.NODE_ENV === 'production' ? 'info' : env.LOG_LEVEL,
  };
});
