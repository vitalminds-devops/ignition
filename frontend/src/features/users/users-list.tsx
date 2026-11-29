'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import { DataTable } from '@/components/data-table';
import { DataTableColumnHeader } from '@/components/data-table-column-header';
import { DataTableFacetedFilter } from '@/components/data-table-faceted-filter';
import { DataTablePagination } from '@/components/data-table-pagination';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
} from '@/components/page-states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { roleLabels } from '@/features/auth/session';
import { ApiError } from '@/lib/api-client';
import { AccountStatus } from './account-status';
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
const DEFAULT_SORT = 'lastName:asc';
// Sortable columns and the API field each one sorts by.
const SORT_FIELDS: Record<string, string> = {
  name: 'lastName',
  username: 'username',
};
const ROLE_OPTIONS = userRoles.map((role) => ({
  value: role,
  label: roleLabels[role],
}));
const STATUS_OPTIONS = [
  { value: 'true', label: 'Active' },
  { value: 'false', label: 'Inactive' },
];
const APPROVAL_OPTIONS = [
  { value: 'true', label: 'Can approve' },
  { value: 'false', label: 'Cannot approve' },
];

interface SessionProps {
  actorId: string;
  csrfToken: string;
}

/** The URL's `sort` (e.g. "username:desc") as TanStack sorting state. */
export function sortingFromQuery(sort: string | null): SortingState {
  const [field, direction] = (sort || DEFAULT_SORT).split(':');
  const id = Object.keys(SORT_FIELDS).find((key) => SORT_FIELDS[key] === field);
  return id ? [{ id, desc: direction === 'desc' }] : [];
}

/** TanStack sorting state as the URL's `sort`; the default order is left out. */
export function queryFromSorting(sorting: SortingState): string {
  const [first] = sorting;
  const field = first && SORT_FIELDS[first.id];
  if (!field) return '';
  const sort = field + ':' + (first.desc ? 'desc' : 'asc');
  return sort === DEFAULT_SORT ? '' : sort;
}

function getColumns({
  actorId,
  csrfToken,
}: SessionProps): ColumnDef<UserAccount>[] {
  return [
    {
      id: 'name',
      enableSorting: true,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Name" />
      ),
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
      enableSorting: true,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Username" />
      ),
      cell: ({ row }) => (
        <span className="font-mono text-[13px] text-muted-foreground">
          {row.original.username}
        </span>
      ),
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
      cell: ({ row }) => <AccountStatus isActive={row.original.isActive} />,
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
    <Button variant="outline" onClick={clearFilters}>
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
        className="flex flex-wrap items-center gap-2"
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
          className="relative w-full sm:w-72"
        >
          <Input
            ref={searchInput}
            name="q"
            aria-label="Search users"
            placeholder="Search name or username"
            maxLength={100}
            defaultValue={params.get('q') ?? ''}
            className="h-9 pr-10 sm:h-9"
          />
          <Button
            type="submit"
            variant="ghost"
            size="icon-sm"
            aria-label="Search"
            className="absolute top-1/2 right-1 size-7 -translate-y-1/2 active:-translate-y-1/2"
          >
            <Search aria-hidden />
          </Button>
        </form>
        <DataTableFacetedFilter
          title="Role"
          options={ROLE_OPTIONS}
          value={params.get('role') ?? ''}
          onChange={(value) => change('role', value)}
        />
        <DataTableFacetedFilter
          title="Status"
          options={STATUS_OPTIONS}
          value={params.get('isActive') ?? ''}
          onChange={(value) => change('isActive', value)}
        />
        <DataTableFacetedFilter
          title="Approval"
          options={APPROVAL_OPTIONS}
          value={params.get('canApproveJobOrders') ?? ''}
          onChange={(value) => change('canApproveJobOrders', value)}
        />
        {clearButton}
      </div>
      <UsersTable
        users={users}
        columns={columns}
        sorting={sortingFromQuery(params.get('sort'))}
        onSortingChange={(sorting) => change('sort', queryFromSorting(sorting))}
        emptyTitle={hasFilters ? 'No matching users' : 'No users yet'}
        emptyAction={clearButton}
      />
      {page && (
        <DataTablePagination
          label="User pages"
          page={page}
          pageSizes={usersPageSizes}
          onPageChange={(target) => change('page', String(target))}
          onPageSizeChange={(size) => change('pageSize', String(size))}
        />
      )}
    </section>
  );
}

function UsersTable({
  users,
  columns,
  sorting,
  onSortingChange,
  emptyTitle,
  emptyAction,
}: {
  users: ReturnType<typeof useUsersQuery>;
  columns: ColumnDef<UserAccount>[];
  sorting: SortingState;
  onSortingChange: (sorting: SortingState) => void;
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
      sorting={sorting}
      onSortingChange={onSortingChange}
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
