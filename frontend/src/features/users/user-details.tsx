'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
} from '@/components/page-states';
import { StatusBadge } from '@/components/status-badge';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { userKeys, usersPath, userUrl } from './api';
import type { UserAccount } from './api';
import { UserActions } from './user-actions';
import { UserForm } from './user-form';

export function UserDetails({
  userId,
  actorId,
  csrfToken,
}: {
  userId: string;
  actorId: string;
  csrfToken: string;
}) {
  const user = useQuery({
    queryKey: userKeys.detail(userId),
    queryFn: ({ signal }) =>
      getBrowserApi().request<UserAccount>(userUrl(userId), { signal }),
    retry: false,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  const error = user.error instanceof ApiError ? user.error : undefined;
  if (error?.status === 403) return <ForbiddenState />;
  return (
    <section className="space-y-5">
      <Link
        href={usersPath}
        className="text-sm text-muted-foreground underline-offset-4 hover:underline"
      >
        Users
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 text-2xl font-semibold tracking-tight wrap-anywhere">
            {user.data
              ? user.data.firstName + ' ' + user.data.lastName
              : 'User details'}
          </h1>
          {user.data && (
            <span className="font-mono text-[13px] text-muted-foreground">
              {user.data.username}
            </span>
          )}
          {user.data && !user.data.isActive && (
            <StatusBadge tone="neutral" icon="off">
              Inactive
            </StatusBadge>
          )}
        </div>
        {user.data && (
          <UserActions
            key={userId}
            user={user.data}
            actorId={actorId}
            csrfToken={csrfToken}
          />
        )}
      </div>
      {user.isPending && (
        <Skeleton
          className="h-96 max-w-3xl rounded-xl"
          aria-label="Loading user details"
        />
      )}
      {error?.status === 404 && <EmptyState title="User not found" />}
      {user.isError && error?.status !== 404 && (
        <ErrorState
          retry={() => void user.refetch()}
          requestId={error?.requestId}
        />
      )}
      {user.data && (
        <UserForm
          key={userId}
          user={user.data}
          actorId={actorId}
          csrfToken={csrfToken}
        />
      )}
    </section>
  );
}
