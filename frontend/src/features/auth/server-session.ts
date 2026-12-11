import 'server-only';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { ApiError } from '@/lib/api-client';
import { getServerApi } from '@/lib/server-api';
import { homeFor, loginPath, signedInDestination } from './session';
import type { Session } from './session';

export const getSession = cache(async (): Promise<Session | null> => {
  const cookie = (await headers()).get('cookie');
  if (!cookie) return null;
  try {
    return await getServerApi().request<Session>('/auth/me', {
      headers: { cookie },
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
});

export async function requireSession(
  area?: 'office' | 'driver',
): Promise<Session> {
  const next = (await headers()).get('x-ignition-path');
  const session = await getSession();
  if (!session) redirect(loginPath(next));
  if (session.user.mustChangePassword)
    redirect(signedInDestination(session.user, next));
  if (area && (session.user.role === 'DRIVER') !== (area === 'driver'))
    redirect(homeFor(session.user.role));
  return session;
}
