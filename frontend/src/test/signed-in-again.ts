import { vi } from 'vitest';
import { createApiClient, rememberTokenOwner } from '@/lib/api-client';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status });
const refusal = (status: number, code: string) =>
  json(status, {
    error: { code, message: 'Refused.', details: [], requestId: 'request-1' },
  });

/**
 * A real API client for a page opened by `user-1`, whose session ends before the first
 * save. After that, someone else is signed in. `tokens` lists the token of every save.
 */
export function signedInAsSomeoneElse() {
  rememberTokenOwner('csrf', 'user-1');
  const tokens: (string | null)[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('/auth/me'))
        return json(200, {
          data: { user: { id: 'user-2' }, csrfToken: 'other-token' },
        });
      const token = new Headers(init.headers).get('X-CSRF-Token');
      tokens.push(token);
      if (tokens.length === 1) return refusal(401, 'UNAUTHENTICATED');
      return token === 'other-token'
        ? json(201, { data: { id: 'saved' } })
        : refusal(403, 'CSRF_TOKEN_INVALID');
    }),
  );
  return { tokens, client: createApiClient('https://ignition.test/api/v1') };
}
