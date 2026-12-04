import { z } from 'zod';

export const s3EnvSchema = z.object({
  S3_ENDPOINT: z
    .url({ protocol: /^https?$/ })
    .pipe(
      z
        .string()
        .refine(
          (value) => value.replace(/\/$/, '') === new URL(value).origin,
          'Expected the S3 API origin',
        ),
    ),
  S3_BUCKET: z.string().min(1),
  S3_REGION: z.string().min(1).default('us-east-1'),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
});

export function s3Config(env: z.infer<typeof s3EnvSchema>) {
  return {
    endpoint: env.S3_ENDPOINT,
    bucket: env.S3_BUCKET,
    region: env.S3_REGION,
    credentials: {
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    },
  };
}
