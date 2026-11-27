import 'server-only';
import { QueryClient } from '@tanstack/react-query';
import { headers } from 'next/headers';
import type { Session } from '@/features/auth/session';
import { createAbility } from '@/features/shell/navigation';
import { getServerApi } from '@/lib/server-api';
import { userKeys, usersQuery, usersUrl, userUrl } from './api';
import type { UserAccount } from './api';

type Search = Record<string, string | string[] | undefined>;

export function canManageUsers(session: Session): boolean {
  return createAbility(session.rules).can('manage', 'User');
}

export async function prefetchUsers(search: Search): Promise<QueryClient> {
  const raw = new URLSearchParams(
    Object.entries(search).flatMap(([key, value]) =>
      typeof value === 'string' ? [[key, value]] : [],
    ),
  );
  const query = usersQuery(raw).toString();
  const cookie = (await headers()).get('cookie') ?? '';
  const client = new QueryClient();
  await client.prefetchQuery({
    queryKey: userKeys.list(query),
    queryFn: () =>
      getServerApi().list<UserAccount>(usersUrl(query), {
        headers: { cookie },
      }),
  });
  return client;
}

export async function prefetchUser(id: string): Promise<QueryClient> {
  const cookie = (await headers()).get('cookie') ?? '';
  const client = new QueryClient();
  await client.prefetchQuery({
    queryKey: userKeys.detail(id),
    queryFn: () =>
      getServerApi().request<UserAccount>(userUrl(id), { headers: { cookie } }),
  });
  return client;
}
