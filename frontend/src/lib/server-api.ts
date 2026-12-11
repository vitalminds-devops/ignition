import 'server-only';

import { createApiClient } from '@/lib/api-client';
import { getServerEnv } from '@/lib/env';

export function getServerApi(): ReturnType<typeof createApiClient> {
  const env = getServerEnv({ API_INTERNAL_URL: process.env.API_INTERNAL_URL });
  return createApiClient(env.API_INTERNAL_URL);
}
