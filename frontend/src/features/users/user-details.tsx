'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { DetailCard, DetailRow, DetailSection } from '@/components/detail-list';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
} from '@/components/page-states';
import { StatusBadge } from '@/components/status-badge';
import { Skeleton } from '@/components/ui/skeleton';
import { roleLabels } from '@/features/auth/session';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { AccountStatus } from './account-status';
import { userKeys, usersPath, userUrl } from './api';
import type { UserAccount } from './api';
import { UserActions } from './user-actions';

const SKELETON_ROWS = 5;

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
    <section className="grid max-w-4xl gap-6">
      <Breadcrumb current={user.data?.username} />
      {user.isPending && <DetailSkeleton />}
      {error?.status === 404 && <EmptyState title="User not found" />}
      {user.isError && error?.status !== 404 && (
        <ErrorState
          retry={() => void user.refetch()}
          requestId={error?.requestId}
        />
      )}
      {user.data && (
        <>
          <UserHeader
            user={user.data}
            actorId={actorId}
            csrfToken={csrfToken}
          />
          <UserSummary user={user.data} />
        </>
      )}
    </section>
  );
}

function Breadcrumb({ current }: { current?: string }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <li>
          <Link
            href={usersPath}
            className="underline-offset-4 hover:text-foreground hover:underline"
          >
            Users
          </Link>
        </li>
        {current && (
          <>
            <li aria-hidden>
              <ChevronRight className="size-3.5" />
            </li>
            <li aria-current="page" className="font-mono text-foreground">
              {current}
            </li>
          </>
        )}
      </ol>
    </nav>
  );
}

function UserHeader({
  user,
  actorId,
  csrfToken,
}: {
  user: UserAccount;
  actorId: string;
  csrfToken: string;
}) {
  const initials = (user.firstName[0] ?? '') + (user.lastName[0] ?? '');
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 items-center gap-4">
        <span
          aria-hidden
          className="grid size-12 shrink-0 place-items-center rounded-full bg-fill text-base font-semibold"
        >
          {initials.toUpperCase()}
        </span>
        <div className="grid min-w-0 gap-1">
          <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">
            {user.firstName} {user.lastName}
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-muted-foreground">
            <span className="font-mono text-[13px]">{user.username}</span>
            <span aria-hidden>·</span>
            <span>{roleLabels[user.role]}</span>
            <AccountStatus isActive={user.isActive} />
          </div>
        </div>
      </div>
      <UserActions
        key={user.id}
        user={user}
        actorId={actorId}
        csrfToken={csrfToken}
      />
    </header>
  );
}

function UserSummary({ user }: { user: UserAccount }) {
  return (
    <DetailCard>
      <DetailSection title="Person">
        <DetailRow label="First name">{user.firstName}</DetailRow>
        <DetailRow label="Middle name">{user.middleName}</DetailRow>
        <DetailRow label="Last name">{user.lastName}</DetailRow>
        <DetailRow label="Job title">{user.jobTitle}</DetailRow>
        <DetailRow label="Department">{user.department?.name}</DetailRow>
      </DetailSection>
      <DetailSection title="Sign-in">
        <DetailRow label="Username">
          <span className="font-mono text-[13px]">{user.username}</span>
        </DetailRow>
        <DetailRow label="Password">
          {user.mustChangePassword ? (
            <StatusBadge tone="warning">
              Temporary, must change at next sign-in
            </StatusBadge>
          ) : (
            'Set by the user'
          )}
        </DetailRow>
      </DetailSection>
      <DetailSection title="Access">
        <DetailRow label="Role">{roleLabels[user.role]}</DetailRow>
        <DetailRow label="Job order approval">
          <ApprovalValue user={user} />
        </DetailRow>
      </DetailSection>
    </DetailCard>
  );
}

function ApprovalValue({ user }: { user: UserAccount }) {
  if (user.role === 'DRIVER')
    return (
      <span className="text-muted-foreground">
        Drivers can’t approve job orders.
      </span>
    );
  if (!user.canApproveJobOrders)
    return <span className="text-muted-foreground">Cannot approve</span>;
  return (
    <div className="grid justify-items-start gap-1.5">
      <StatusBadge tone="done">Can approve</StatusBadge>
      <p className="text-[13px] text-muted-foreground">
        Approves or returns job orders submitted by others, never their own.
      </p>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div aria-busy aria-label="Loading user details" className="grid gap-6">
      <div className="flex items-center gap-4">
        <Skeleton className="size-12 rounded-full" />
        <div className="grid gap-2">
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-4 w-40" />
        </div>
      </div>
      <DetailCard>
        <div className="grid gap-4 p-6">
          {Array.from({ length: SKELETON_ROWS }, (_, index) => (
            <div key={index} className="grid gap-6 sm:grid-cols-[13rem_1fr]">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-48" />
            </div>
          ))}
        </div>
      </DetailCard>
    </div>
  );
}
