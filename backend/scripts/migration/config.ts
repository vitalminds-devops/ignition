import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { postgresUrlSchema } from '#src/config/postgres-url.js';

export const REPOSITORY_ROOT = fileURLToPath(
  new URL('../../../', import.meta.url),
);
const LOOPBACK_HOSTS = ['127.0.0.1', '[::1]'];
const identifier = z.string().regex(/^[a-z_][a-z0-9_]*$/i);
const schemaIdentifier = z.string().regex(/^[a-z_][a-z0-9_]*$/);
const targetUrl = postgresUrlSchema
  .transform((value) => new URL(value))
  .refine(
    (url) =>
      LOOPBACK_HOSTS.includes(url.hostname) &&
      !url.hash &&
      url.username.length > 0 &&
      url.password.length > 0 &&
      url.port !== '0' &&
      identifier.safeParse(url.pathname.slice(1)).success &&
      [...url.searchParams.keys()].every((key) => key === 'schema') &&
      url.searchParams.getAll('schema').length <= 1 &&
      schemaIdentifier.safeParse(url.searchParams.get('schema') ?? 'public')
        .success,
  );

const sourceEnvironment = z.object({
  LEGACY_DATABASE_HOST: z.enum(['127.0.0.1', '::1']).default('127.0.0.1'),
  LEGACY_DATABASE_PORT: z
    .string()
    .regex(/^\d+$/)
    .default('3307')
    .transform(Number)
    .pipe(z.number().int().min(1).max(65_535)),
  LEGACY_DATABASE_NAME: identifier,
  LEGACY_DATABASE_USER: identifier,
  LEGACY_DATABASE_PASSWORD: z.string().min(1),
  MIGRATION_WORKSPACE: z.string().min(1).default('migration-workspace'),
  LEGACY_UPLOAD_ROOT: z.string().min(1).default('source/uploads'),
  MIGRATION_ALLOW_WRITE: z.literal('false').default('false'),
});
const environment = sourceEnvironment.extend({
  MIGRATION_TARGET_DATABASE_URL: targetUrl,
});

export class InspectionError extends Error {
  constructor(
    message: string,
    readonly exitCode = 3,
  ) {
    super(message);
  }
}

function parseEnvironment<T>(schema: z.ZodType<T>, env: NodeJS.ProcessEnv): T {
  const result = schema.safeParse(env);
  if (!result.success) {
    const fields = result.error.issues.map(({ path }) => path.join('.'));
    throw new InspectionError(
      `Invalid migration settings: ${fields.join(', ')}`,
      2,
    );
  }
  return result.data;
}

function toSourceConfig(value: z.output<typeof sourceEnvironment>) {
  const workspace = value.MIGRATION_WORKSPACE;
  return {
    uploadRoot: value.LEGACY_UPLOAD_ROOT,
    legacy: {
      host: value.LEGACY_DATABASE_HOST,
      port: value.LEGACY_DATABASE_PORT,
      database: value.LEGACY_DATABASE_NAME,
      user: value.LEGACY_DATABASE_USER,
      password: value.LEGACY_DATABASE_PASSWORD,
    },
    workspace: isAbsolute(workspace)
      ? workspace
      : resolve(REPOSITORY_ROOT, workspace),
  };
}

export function readSourceConfig(
  env: NodeJS.ProcessEnv,
): ReturnType<typeof toSourceConfig> {
  return toSourceConfig(parseEnvironment(sourceEnvironment, env));
}

export function readConfig(env: NodeJS.ProcessEnv) {
  const value = parseEnvironment(environment, env);
  const url = value.MIGRATION_TARGET_DATABASE_URL;
  const schema = url.searchParams.get('schema') ?? 'public';
  url.searchParams.set('schema', schema);
  url.port ||= '5432';
  return {
    ...toSourceConfig(value),
    target: { url: url.href, database: url.pathname.slice(1), schema },
  };
}

export type MigrationConfig = ReturnType<typeof readConfig>;

/** Read-only planning for the repository's local development database. */
export function readDevelopmentPlanConfig(env: NodeJS.ProcessEnv) {
  const config = readConfig(env);
  const uploadRoot = env.MIGRATION_DEVELOPMENT_UPLOAD_ROOT;
  if (config.target.database !== 'vms_dev' || config.target.schema !== 'public')
    throw new InspectionError(
      'Development planning requires the local vms_dev database and public schema.',
      2,
    );
  if (!uploadRoot || !isAbsolute(uploadRoot))
    throw new InspectionError(
      'Set MIGRATION_DEVELOPMENT_UPLOAD_ROOT to the absolute development upload path.',
      2,
    );
  const timezone = env.LEGACY_TIMEZONE;
  if (timezone !== 'Asia/Manila' && timezone !== 'UTC')
    throw new InspectionError(
      'Set LEGACY_TIMEZONE to Asia/Manila or UTC for development planning.',
      2,
    );
  return { ...config, developmentUploadRoot: resolve(uploadRoot), timezone };
}
