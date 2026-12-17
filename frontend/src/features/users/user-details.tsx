'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { DetailCard, DetailRow, DetailSection } from '@/components/detail-list';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
} from '@/components/page-states';
import { StatusBadge } from '@/components/status-badge';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Skeleton } from '@/components/ui/skeleton';
import { UserAvatar } from '@/components/user-avatar';
import { roleLabels } from '@/features/auth/session';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { AccountStatus } from './account-status';
import { userKeys, usersPath, userUrl } from './api';
import type { UserAccount } from './api';
import { UserActions } from './user-actions';

const SKELETON_ROWS = 5;

const USER_TUTORIAL = [
  {
    target: 'user-reset-password',
    title: 'Reset the password',
    body: 'Generate a temporary password. The user must change it at the next sign-in.',
  },
  {
    target: 'user-edit',
    title: 'Edit the user',
    body: 'Change the name, department, role, or job order approval access.',
  },
  {
    target: 'user-more',
    title: 'Activate or deactivate',
    body: 'Open More actions to stop or restore this account’s sign-in.',
  },
  {
    target: 'user-summary',
    title: 'Check the access',
    body: 'See the role, approval access, and whether the password is still temporary.',
  },
];

export function UserDetails({
  userId,
  actorId,
  csrfToken,
}: {
  userId: string;
  actorId: string;
  csrfToken: string;
}) {
  useTutorial({
    id: 'page:user-detail',
    label: 'This page',
    steps: USER_TUTORIAL,
  });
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
      <UsersBreadcrumb current={user.data?.username} />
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

function UsersBreadcrumb({ current }: { current?: string }) {
  return (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink asChild>
            <Link href={usersPath}>Users</Link>
          </BreadcrumbLink>
        </BreadcrumbItem>
        {current && (
          <>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage className="font-mono">{current}</BreadcrumbPage>
            </BreadcrumbItem>
          </>
        )}
      </BreadcrumbList>
    </Breadcrumb>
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
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 items-center gap-4">
        <UserAvatar
          firstName={user.firstName}
          lastName={user.lastName}
          size="lg"
          className="size-12 text-base"
        />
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
    <DetailCard data-tour="user-summary">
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
