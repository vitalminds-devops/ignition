'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  CircleCheck,
  CircleMinus,
  Plus,
  Search,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { DataTable } from '@/components/data-table';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
} from '@/components/page-states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { roleLabels } from '@/features/auth/session';
import { ApiError } from '@/lib/api-client';
import type { PageMeta } from '@/lib/api-client';
import {
  listUsers,
  userKeys,
  userRoles,
  usersPageSizes,
  usersPath,
  usersQuery,
} from './api';
import type { UserAccount } from './api';

const columns: ColumnDef<UserAccount>[] = [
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
  { accessorKey: 'username', header: 'Username' },
  {
    accessorKey: 'role',
    header: 'Role',
    cell: ({ row }) => (
      <Badge
        variant="outline"
        className="rounded-full font-normal text-muted-foreground"
      >
        {roleLabels[row.original.role]}
      </Badge>
    ),
  },
  {
    id: 'department',
    header: 'Department',
    cell: ({ row }) => row.original.department?.name ?? '—',
  },
  {
    id: 'approval',
    header: 'Job order approval',
    cell: ({ row }) => (row.original.canApproveJobOrders ? 'Yes' : 'No'),
  },
  {
    id: 'status',
    header: 'Status',
    cell: ({ row }) => (
      <Badge
        variant="outline"
        className="rounded-full bg-background font-normal text-muted-foreground"
      >
        {row.original.isActive ? (
          <CircleCheck
            className="text-emerald-700 dark:text-emerald-400"
            aria-hidden
          />
        ) : (
          <CircleMinus aria-hidden />
        )}
        {row.original.isActive ? 'Active' : 'Inactive'}
      </Badge>
    ),
  },
];

export function UsersList() {
  const params = usersQuery(useSearchParams());
  const router = useRouter();
  const query = params.toString();
  const users = useQuery({
    queryKey: userKeys.list(query),
    queryFn: ({ signal }) => listUsers(query, signal),
    retry: false,
    staleTime: 30_000,
  });

  function change(key: string, value: string): void {
    if (key !== 'page') params.delete('page');
    if (value) params.set(key, value);
    else params.delete(key);
    const next = usersQuery(params).toString();
    router.replace(next ? usersPath + '?' + next : usersPath, {
      scroll: false,
    });
  }

  if (users.error instanceof ApiError && users.error.status === 403)
    return <ForbiddenState />;
  const page = users.data?.meta;
  const hasFilters = ['q', 'role', 'isActive', 'canApproveJobOrders'].some(
    (key) => params.has(key),
  );

  return (
    <section className="min-w-0 space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Users</h1>
        <Button asChild>
          <Link href={usersPath + '/new'}>
            <Plus aria-hidden /> New user
          </Link>
        </Button>
      </header>
      <div className="grid gap-x-3 gap-y-4 rounded-lg border bg-card p-4 sm:grid-cols-2 xl:grid-cols-5">
        <form
          key={params.get('q') ?? ''}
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
          <div className="flex gap-1">
            <Input
              id="users-search"
              name="q"
              maxLength={100}
              defaultValue={params.get('q') ?? ''}
            />
            <Button
              type="submit"
              variant="outline"
              size="icon"
              aria-label="Search"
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
          value={params.get('sort') ?? ''}
          onChange={(value) => change('sort', value)}
          options={[
            ['', 'Last name (A–Z)'],
            ['lastName:desc', 'Last name (Z–A)'],
            ['username:asc', 'Username (A–Z)'],
            ['createdAt:desc', 'Newest first'],
          ]}
        />
      </div>
      {users.isPending && (
        <Skeleton className="h-48 w-full" aria-label="Loading users" />
      )}
      {users.isError && (
        <ErrorState
          retry={() => void users.refetch()}
          requestId={
            users.error instanceof ApiError ? users.error.requestId : undefined
          }
        />
      )}
      {users.data &&
        (users.data.data.length ? (
          <DataTable
            caption="User directory"
            columns={columns}
            rows={users.data.data}
            rowId={(user) => user.id}
            striped
          />
        ) : (
          <EmptyState
            title={hasFilters ? 'No matching users' : 'No users yet'}
          />
        ))}
      {page && <UsersPagination page={page} change={change} />}
    </section>
  );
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
    <nav
      aria-label="User pages"
      className="flex flex-wrap items-center gap-x-5 gap-y-3 px-1"
    >
      <p className="mr-auto text-sm text-muted-foreground">
        {page.totalItems} {page.totalItems === 1 ? 'user' : 'users'}
      </p>
      <div className="flex items-center gap-2">
        <Label htmlFor="users-page-size" className="whitespace-nowrap">
          Rows per page
        </Label>
        <NativeSelect
          id="users-page-size"
          value={String(page.pageSize)}
          onChange={(event) => change('pageSize', event.target.value)}
        >
          {usersPageSizes.map((size) => (
            <NativeSelectOption key={size} value={size}>
              {size}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <span className="whitespace-nowrap text-sm font-medium">
        Page {page.page} of {totalPages}
      </span>
      <div className="flex gap-1.5">
        {controls.map(({ label, icon: Icon, target, disabled }) => (
          <Button
            key={label}
            variant="outline"
            size="icon-sm"
            aria-label={label}
            title={label}
            disabled={disabled}
            onClick={() => change('page', String(target))}
          >
            <Icon aria-hidden />
          </Button>
        ))}
      </div>
    </nav>
  );
}

function UserFilter({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly (readonly [string, string])[];
}) {
  const id = 'users-' + label.toLowerCase().replaceAll(' ', '-');
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <NativeSelect
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full"
      >
        {options.map(([key, name]) => (
          <NativeSelectOption key={key} value={key}>
            {name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}
