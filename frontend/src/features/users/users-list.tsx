'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Search,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import { DataTable } from '@/components/data-table';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
} from '@/components/page-states';
import { StatusBadge } from '@/components/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
} from '@/components/ui/pagination';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { roleLabels } from '@/features/auth/session';
import { ApiError } from '@/lib/api-client';
import type { PageMeta } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import {
  listUsers,
  userKeys,
  userRoles,
  usersPageSizes,
  usersPath,
  usersQuery,
} from './api';
import type { UserAccount } from './api';
import { UserRowActions } from './user-actions';
import { AddUserDialog } from './user-form-dialog';

const FILTER_KEYS = ['q', 'role', 'isActive', 'canApproveJobOrders'];
// An applied filter turns ink so it's clear the list is narrowed (DESIGN.md).
const ACTIVE_FILTER_CLASS =
  'bg-primary text-primary-foreground hover:bg-primary/85 [&_svg:not([class*=text-])]:text-primary-foreground';

interface SessionProps {
  actorId: string;
  csrfToken: string;
}

function getColumns({
  actorId,
  csrfToken,
}: SessionProps): ColumnDef<UserAccount>[] {
  return [
    {
      id: 'name',
      header: 'Name',
      cell: ({ row: { original: user } }) => (
        <Link
          className="block max-w-40 truncate font-medium underline-offset-4 hover:underline sm:max-w-56"
          title={user.firstName + ' ' + user.lastName}
          href={usersPath + '/' + user.id}
        >
          {user.firstName} {user.lastName}
        </Link>
      ),
    },
    {
      accessorKey: 'username',
      header: 'Username',
      meta: { className: 'font-mono text-[13px] text-muted-foreground' },
    },
    {
      accessorKey: 'role',
      header: 'Role',
      cell: ({ row }) => roleLabels[row.original.role],
    },
    {
      id: 'department',
      header: 'Department',
      cell: ({ row }) => row.original.department?.name ?? '—',
    },
    {
      id: 'approval',
      header: 'Job order approval',
      cell: ({ row }) =>
        row.original.canApproveJobOrders ? (
          <Badge variant="neutral">Can approve</Badge>
        ) : (
          <span className="sr-only">Cannot approve</span>
        ),
    },
    {
      id: 'status',
      header: 'Status',
      cell: ({ row }) =>
        row.original.isActive ? (
          <span className="text-muted-foreground">Active</span>
        ) : (
          <StatusBadge tone="neutral" icon="off">
            Inactive
          </StatusBadge>
        ),
    },
    {
      id: 'actions',
      header: () => <span className="sr-only">Actions</span>,
      meta: { className: 'w-14 px-2 text-right' },
      cell: ({ row }) => (
        <UserRowActions
          user={row.original}
          actorId={actorId}
          csrfToken={csrfToken}
        />
      ),
    },
  ];
}

export function UsersList({ actorId, csrfToken }: SessionProps) {
  const params = usersQuery(useSearchParams());
  const router = useRouter();
  const searchInput = useRef<HTMLInputElement>(null);
  const focusSearchAfterClear = useRef(false);
  const hasFilters = FILTER_KEYS.some((key) => params.has(key));
  const query = params.toString();
  const columns = useMemo(
    () => getColumns({ actorId, csrfToken }),
    [actorId, csrfToken],
  );
  const users = useUsersQuery(query);

  useEffect(() => {
    if (!hasFilters && focusSearchAfterClear.current) {
      focusSearchAfterClear.current = false;
      searchInput.current?.focus();
    }
  }, [hasFilters]);

  function replaceParams(): void {
    const next = usersQuery(params).toString();
    router.replace(next ? usersPath + '?' + next : usersPath, {
      scroll: false,
    });
  }

  function change(key: string, value: string): void {
    if (key !== 'page') params.delete('page');
    if (value) params.set(key, value);
    else params.delete(key);
    replaceParams();
  }

  function clearFilters(): void {
    for (const key of FILTER_KEYS) params.delete(key);
    params.delete('page');
    if (searchInput.current) searchInput.current.value = '';
    focusSearchAfterClear.current = true;
    replaceParams();
  }

  if (users.error instanceof ApiError && users.error.status === 403)
    return <ForbiddenState />;
  const page = users.data?.meta;
  const clearButton = hasFilters && (
    <Button variant="ghost" size="lg" onClick={clearFilters}>
      Clear filters
    </Button>
  );

  return (
    <section className="min-w-0 space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Users</h1>
          <p className="min-h-5 text-muted-foreground">
            {page &&
              page.totalItems +
                (page.totalItems === 1 ? ' user' : ' users') +
                (hasFilters ? ' match these filters' : '')}
          </p>
        </div>
        <AddUserDialog actorId={actorId} csrfToken={csrfToken} />
      </header>
      <div
        role="group"
        aria-label="User filters"
        className={cn(
          'grid items-end gap-x-3 gap-y-4 sm:grid-cols-2',
          hasFilters
            ? 'xl:grid-cols-[minmax(14rem,1.4fr)_repeat(4,minmax(0,1fr))_auto]'
            : 'xl:grid-cols-[minmax(14rem,1.4fr)_repeat(4,minmax(0,1fr))]',
        )}
      >
        <form
          key={params.get('q') ?? ''}
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            change(
              'q',
              String(new FormData(event.currentTarget).get('q') ?? '').trim(),
            );
          }}
          className="space-y-1.5"
        >
          <Label htmlFor="users-search">Search users</Label>
          <div className="relative">
            <Input
              ref={searchInput}
              id="users-search"
              name="q"
              placeholder="Name or username"
              maxLength={100}
              defaultValue={params.get('q') ?? ''}
              className={cn(
                'pr-11',
                params.get('q') && 'border-subtle-foreground bg-background',
              )}
            />
            <Button
              type="submit"
              variant="ghost"
              size="icon-sm"
              aria-label="Search"
              className="absolute top-1/2 right-1.5 -translate-y-1/2 active:-translate-y-1/2"
            >
              <Search aria-hidden />
            </Button>
          </div>
        </form>
        <UserFilter
          label="Role"
          value={params.get('role') ?? ''}
          onChange={(value) => change('role', value)}
          options={[
            ['', 'All roles'],
            ...userRoles.map((role) => [role, roleLabels[role]] as const),
          ]}
        />
        <UserFilter
          label="Status"
          value={params.get('isActive') ?? ''}
          onChange={(value) => change('isActive', value)}
          options={[
            ['', 'All statuses'],
            ['true', 'Active'],
            ['false', 'Inactive'],
          ]}
        />
        <UserFilter
          label="Job order approval"
          value={params.get('canApproveJobOrders') ?? ''}
          onChange={(value) => change('canApproveJobOrders', value)}
          options={[
            ['', 'Any permission'],
            ['true', 'Can approve'],
            ['false', 'Cannot approve'],
          ]}
        />
        <UserFilter
          label="Sort by"
          isFilter={false}
          value={params.get('sort') ?? ''}
          onChange={(value) => change('sort', value)}
          options={[
            ['', 'Last name (A–Z)'],
            ['lastName:desc', 'Last name (Z–A)'],
            ['username:asc', 'Username (A–Z)'],
            ['createdAt:desc', 'Newest first'],
          ]}
        />
        {clearButton && <div className="justify-self-start">{clearButton}</div>}
      </div>
      <UsersTable
        users={users}
        columns={columns}
        emptyTitle={hasFilters ? 'No matching users' : 'No users yet'}
        emptyAction={clearButton}
      />
      {page && <UsersPagination page={page} change={change} />}
    </section>
  );
}

function UsersTable({
  users,
  columns,
  emptyTitle,
  emptyAction,
}: {
  users: ReturnType<typeof useUsersQuery>;
  columns: ColumnDef<UserAccount>[];
  emptyTitle: string;
  emptyAction: ReactNode;
}) {
  if (users.isError)
    return (
      <ErrorState
        retry={() => void users.refetch()}
        requestId={
          users.error instanceof ApiError ? users.error.requestId : undefined
        }
      />
    );
  if (users.data && !users.data.data.length)
    return <EmptyState title={emptyTitle} action={emptyAction} />;
  return (
    <DataTable
      caption="User directory"
      columns={columns}
      rows={users.data?.data ?? []}
      rowId={(user) => user.id}
      isLoading={users.isPending}
    />
  );
}

function useUsersQuery(query: string) {
  return useQuery({
    queryKey: userKeys.list(query),
    queryFn: ({ signal }) => listUsers(query, signal),
    retry: false,
    staleTime: 30_000,
  });
}

function UsersPagination({
  page,
  change,
}: {
  page: PageMeta;
  change: (key: string, value: string) => void;
}) {
  const totalPages = Math.max(1, page.totalPages);
  const controls = [
    {
      label: 'First page',
      icon: ChevronsLeft,
      target: 1,
      disabled: page.page <= 1,
    },
    {
      label: 'Previous page',
      icon: ChevronLeft,
      target: Math.min(page.page - 1, totalPages),
      disabled: page.page <= 1,
    },
    {
      label: 'Next page',
      icon: ChevronRight,
      target: page.page + 1,
      disabled: page.page >= totalPages,
    },
    {
      label: 'Last page',
      icon: ChevronsRight,
      target: totalPages,
      disabled: page.page >= totalPages,
    },
  ];
  return (
    <Pagination aria-label="User pages" className="justify-start">
      <PaginationContent className="w-full flex-wrap items-center justify-end gap-x-5 gap-y-3">
        <PaginationItem className="flex items-center gap-2">
          <Label htmlFor="users-page-size" className="whitespace-nowrap">
            Rows per page
          </Label>
          <Select
            value={String(page.pageSize)}
            onValueChange={(value) => change('pageSize', value)}
          >
            <SelectTrigger id="users-page-size" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {usersPageSizes.map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </PaginationItem>
        <PaginationItem
          aria-current="page"
          className="text-sm whitespace-nowrap text-muted-foreground"
        >
          Page {page.page} of {totalPages}
        </PaginationItem>
        <PaginationItem className="flex gap-1">
          {controls.map(({ label, icon: Icon, target, disabled }) => (
            <Button
              key={label}
              variant="ghost"
              size="icon-sm"
              aria-label={label}
              title={label}
              disabled={disabled}
              onClick={() => change('page', String(target))}
            >
              <Icon aria-hidden />
            </Button>
          ))}
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  );
}

function UserFilter({
  label,
  value,
  onChange,
  options,
  isFilter = true,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly (readonly [string, string])[];
  isFilter?: boolean;
}) {
  const id = 'users-' + label.toLowerCase().replaceAll(' ', '-');
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={value || 'all'}
        onValueChange={(selected) =>
          onChange(selected === 'all' ? '' : selected)
        }
      >
        <SelectTrigger
          id={id}
          className={cn('w-full', isFilter && value && ACTIVE_FILTER_CLASS)}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper">
          {options.map(([key, name]) => (
            <SelectItem key={key} value={key || 'all'}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
