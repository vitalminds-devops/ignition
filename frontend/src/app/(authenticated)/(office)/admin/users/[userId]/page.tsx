import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { canManageUsers, prefetchUser } from '@/features/users/server-data';
import { UserDetails } from '@/features/users/user-details';

export default async function UserDetailPage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const [{ userId }, session] = await Promise.all([
    params,
    requireSession('office'),
  ]);
  if (!canManageUsers(session)) return <ForbiddenState />;
  if (!z.uuid().safeParse(userId).success) notFound();
  const client = await prefetchUser(userId);
  return (
    <HydrationBoundary state={dehydrate(client)}>
      <UserDetails
        userId={userId}
        actorId={session.user.id}
        csrfToken={session.csrfToken}
      />
    </HydrationBoundary>
  );
}
