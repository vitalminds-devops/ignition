import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { canManageUsers, prefetchUsers } from '@/features/users/server-data';
import { UsersList } from '@/features/users/users-list';

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireSession('office');
  if (!canManageUsers(session)) return <ForbiddenState />;
  const client = await prefetchUsers(await searchParams);
  return (
    <HydrationBoundary state={dehydrate(client)}>
      <UsersList actorId={session.user.id} csrfToken={session.csrfToken} />
    </HydrationBoundary>
  );
}
