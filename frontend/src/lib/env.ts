import { z } from 'zod';

const apiPath = '/api/v1';
const absoluteApiUrl = z
  .url({ protocol: /^https?$/ })
  .pipe(
    z.string().refine((value) => {
      const url = new URL(value);
      return (
        !url.username &&
        !url.password &&
        !url.search &&
        !url.hash &&
        url.pathname.replace(/\/$/, '') === apiPath
      );
    }, 'Expected an HTTP(S) API URL ending in /api/v1'),
  )
  .transform((value) => value.replace(/\/$/, ''));

const publicEnvSchema = z.object({
  NEXT_PUBLIC_API_URL: z.literal(apiPath).or(absoluteApiUrl).default(apiPath),
});
const serverEnvSchema = z.object({ API_INTERNAL_URL: absoluteApiUrl });

export function getPublicEnv(): z.infer<typeof publicEnvSchema> {
  return publicEnvSchema.parse({
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  });
}

export function getServerEnv(input: {
  API_INTERNAL_URL?: string;
}): z.infer<typeof serverEnvSchema> {
  return serverEnvSchema.parse(input);
}
