import { registerAs } from '@nestjs/config';
import { isAbsolute } from 'node:path';
import { z } from 'zod';
import { postgresUrlSchema } from './postgres-url.js';
import { s3Config, s3EnvSchema } from './s3-config.js';

// Copied env templates leave optional values empty; treat `KEY=` as unset.
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) => (value === '' ? undefined : value),
    schema.optional(),
  );

const envSchema = z.object({
  DATABASE_URL: postgresUrlSchema,
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  SESSION_COOKIE_NAME: z
    .string()
    .regex(/^[a-zA-Z0-9_-]+$/)
    .default('ignition_session'),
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
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  // Email is optional: without MAIL_TRANSPORT the digest is recorded as failed, and in-app reminders still work (AC-13.4).
  MAIL_TRANSPORT: optional(z.enum(['smtp'])),
  SMTP_HOST: optional(z.string().min(1)),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_USER: optional(z.string().min(1)),
  SMTP_PASSWORD: optional(z.string().min(1)),
  SMTP_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  MAIL_FROM: optional(z.string().min(3)),
  MAIL_REDIRECT_TO: optional(z.email()),
});
const storageEnvSchema = z.discriminatedUnion('FILE_STORAGE_DRIVER', [
  z.object({
    FILE_STORAGE_DRIVER: z.literal('filesystem'),
    UPLOADS_DIR: z
      .string()
      .min(1)
      .refine(isAbsolute, 'Expected an absolute path'),
  }),
  s3EnvSchema.extend({ FILE_STORAGE_DRIVER: z.literal('s3') }),
]);
const checkedEnvSchema = envSchema
  .and(storageEnvSchema)
  .superRefine((env, ctx) => {
    if (env.MAIL_TRANSPORT !== 'smtp') return;
    for (const name of ['SMTP_HOST', 'MAIL_FROM'] as const) {
      if (!env[name])
        ctx.addIssue({
          code: 'custom',
          path: [name],
          message: 'Required for SMTP',
        });
    }
  });

export function validateEnv(
  input: Record<string, unknown>,
): z.infer<typeof checkedEnvSchema> {
  const result = checkedEnvSchema.safeParse({
    ...input,
    FILE_STORAGE_DRIVER: input.FILE_STORAGE_DRIVER ?? 'filesystem',
  });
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
    ...(env.FILE_STORAGE_DRIVER === 's3'
      ? { storageDriver: 's3' as const, s3: s3Config(env) }
      : { storageDriver: 'filesystem' as const, uploadsDir: env.UPLOADS_DIR }),
    logLevel: env.NODE_ENV === 'production' ? 'info' : env.LOG_LEVEL,
    mail: {
      transport: env.MAIL_TRANSPORT,
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      user: env.SMTP_USER,
      password: env.SMTP_PASSWORD,
      secure: env.SMTP_SECURE,
      from: env.MAIL_FROM,
      redirectTo: env.MAIL_REDIRECT_TO,
    },
  };
});
