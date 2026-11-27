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
import { useEffect, useRef } from 'react';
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
import { Skeleton } from '@/components/ui/skeleton';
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

const CONTROL_CLASS =
  'rounded-lg border-border/75 bg-background shadow-xs hover:border-border motion-reduce:transition-none';
const FIELD_CLASS = cn(
  CONTROL_CLASS,
  'transition-[border-color,box-shadow] focus-visible:border-ring',
);
const SELECT_CLASS = cn(FIELD_CLASS, '[&>svg]:opacity-75');
const FILTER_KEYS = ['q', 'role', 'isActive', 'canApproveJobOrders'];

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
  const searchInput = useRef<HTMLInputElement>(null);
  const focusSearchAfterClear = useRef(false);
  const hasFilters = FILTER_KEYS.some((key) => params.has(key));
  const query = params.toString();
  const users = useQuery({
    queryKey: userKeys.list(query),
    queryFn: ({ signal }) => listUsers(query, signal),
    retry: false,
    staleTime: 30_000,
  });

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
    <Button variant="outline" className={CONTROL_CLASS} onClick={clearFilters}>
      Clear filters
    </Button>
  );

  return (
    <section className="min-w-0 space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Users</h1>
        <Button asChild variant="outline" className={CONTROL_CLASS}>
          <Link href={usersPath + '/new'}>
            <Plus aria-hidden /> New user
          </Link>
        </Button>
      </header>
      <div
        role="group"
        aria-label="User filters"
        className={cn(
          'grid gap-x-3 gap-y-4 rounded-lg bg-card p-[calc(1rem_+_1px)] sm:grid-cols-2',
          hasFilters
            ? 'xl:grid-cols-[minmax(13rem,1fr)_repeat(4,minmax(0,1fr))_auto]'
            : 'xl:grid-cols-[minmax(13rem,1fr)_repeat(4,minmax(0,1fr))]',
        )}
      >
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
          <div className="flex gap-2">
            <Input
              ref={searchInput}
              id="users-search"
              name="q"
              placeholder="Name or username"
              maxLength={100}
              defaultValue={params.get('q') ?? ''}
              className={FIELD_CLASS}
            />
            <Button
              type="submit"
              variant="outline"
              size="icon"
              aria-label="Search"
              className={CONTROL_CLASS}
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
        {clearButton && (
          <div className="self-end justify-self-end">{clearButton}</div>
        )}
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
            action={clearButton}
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
    <Pagination aria-label="User pages" className="justify-start px-1">
      <PaginationContent className="w-full flex-wrap items-center gap-x-5 gap-y-3">
        <PaginationItem className="mr-auto text-sm text-muted-foreground">
          {page.totalItems} {page.totalItems === 1 ? 'user' : 'users'}
        </PaginationItem>
        <PaginationItem className="flex items-center gap-2">
          <Label htmlFor="users-page-size" className="whitespace-nowrap">
            Rows per page
          </Label>
          <Select
            value={String(page.pageSize)}
            onValueChange={(value) => change('pageSize', value)}
          >
            <SelectTrigger
              id="users-page-size"
              size="sm"
              className={SELECT_CLASS}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" className="rounded-lg">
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
          className="whitespace-nowrap text-sm font-medium"
        >
          Page {page.page} of {totalPages}
        </PaginationItem>
        <PaginationItem className="flex gap-1.5">
          {controls.map(({ label, icon: Icon, target, disabled }) => (
            <Button
              key={label}
              variant="outline"
              size="icon-sm"
              aria-label={label}
              title={label}
              disabled={disabled}
              className={CONTROL_CLASS}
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
      <Select
        value={value || 'all'}
        onValueChange={(selected) =>
          onChange(selected === 'all' ? '' : selected)
        }
      >
        <SelectTrigger id={id} className={cn(SELECT_CLASS, 'w-full')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" className="rounded-lg">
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
