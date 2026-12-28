'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { SortingState } from '@tanstack/react-table';
import type { ColumnDef } from '@/components/data-table';
import { Ellipsis, Pencil, Plus } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';
import { RecordListHeading } from '@/components/record-list-heading';
import { DataTable } from '@/components/data-table';
import { DataTableColumnHeader } from '@/components/data-table-column-header';
import { DataTableFacetedFilter } from '@/components/data-table-faceted-filter';
import { DataTablePagination } from '@/components/data-table-pagination';
import { ErrorState, ForbiddenState } from '@/components/page-states';
import { ListSearch } from '@/components/list-search';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { StatusBadge } from '@/components/status-badge';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import {
  directories,
  directoryQuery,
  pageSizes,
  recordName,
} from './directory';
import type { Directory, DirectoryRecord } from './directory';
import { DirectoryFormDialog } from './directory-form-dialog';

const statuses = [
  { value: 'true', label: 'Active' },
  { value: 'false', label: 'Inactive' },
  { value: 'all', label: 'All' },
];

const DIRECTORY_TUTORIALS = {
  vendors: [
    {
      target: 'directory-create',
      title: 'Add a vendor',
      body: 'Record a supplier with its code and contact details.',
    },
    {
      target: 'directory-filters',
      title: 'Find a vendor',
      body: 'Search a name or code, or show active, inactive, or all vendors.',
    },
  ],
  mechanics: [
    {
      target: 'directory-create',
      title: 'Add a mechanic',
      body: 'Record a mechanic and their contact details.',
    },
    {
      target: 'directory-filters',
      title: 'Find a mechanic',
      body: 'Search a name, or show active, inactive, or all mechanics.',
    },
  ],
};

export function DirectoryList({
  directory,
  canManage,
  csrfToken,
}: {
  directory: Directory;
  canManage: boolean;
  csrfToken: string;
}) {
  useTutorial({
    id: `page:${directory}`,
    label: 'This page',
    steps: DIRECTORY_TUTORIALS[directory],
  });
  const { title, singular, sort } = directories[directory];
  const path = '/' + directory;
  const router = useRouter();
  const searchParams = useSearchParams();
  const query = directoryQuery(directory, searchParams);
  const status = query.get('isActive') ?? 'all';
  const search = query.toString();
  const cache = useQueryClient();
  const results = useQuery({
    queryKey: [directory, 'list', search],
    queryFn: ({ signal }) =>
      getBrowserApi().list<DirectoryRecord>(
        path + (search ? '?' + search : ''),
        { signal },
      ),
    retry: false,
  });
  const [editing, setEditing] = useState<DirectoryRecord | null | undefined>();
  const opener = useRef<HTMLButtonElement | null>(null);
  const createButton = useRef<HTMLButtonElement>(null);
  const [sortField, direction] = (query.get('sort') ?? sort + ':asc').split(
    ':',
  );

  function change(key: string, value: string) {
    const next = new URLSearchParams(searchParams);
    if (key !== 'page') next.delete('page');
    if (value) next.set(key, value);
    else next.delete(key);
    router.replace(next.size ? path + '?' + next.toString() : path, {
      scroll: false,
    });
  }

  function changeSort(sorting: SortingState) {
    const [first] = sorting;
    change('sort', first ? first.id + (first.desc ? ':desc' : ':asc') : '');
  }

  const columns = useMemo(() => {
    const entries: ColumnDef<DirectoryRecord>[] = [
      {
        id: sort,
        enableSorting: true,
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Name" />
        ),
        cell: ({ row }) => (
          <span className="font-medium">{recordName(row.original)}</span>
        ),
      },
      ...(directory === 'vendors' ? [vendorCodeColumn] : []),
      {
        id: 'contactNumber',
        header: 'Contact number',
        cell: ({ row }) => row.original.contactNumber ?? '—',
      },
      {
        id: 'address',
        header: 'Address',
        cell: ({ row }) => (
          <span className="block max-w-64 whitespace-normal wrap-break-word">
            {row.original.address ?? '—'}
          </span>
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
    ];
    if (canManage)
      entries.push({
        id: 'actions',
        header: () => <span className="sr-only">Actions</span>,
        meta: { className: 'w-14 px-2 text-right' },
        cell: ({ row }) => (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={'Actions for ' + recordName(row.original)}
                onClick={(event) => {
                  opener.current = event.currentTarget;
                }}
                onKeyDown={(event) => {
                  opener.current = event.currentTarget;
                }}
              >
                <Ellipsis aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setEditing(row.original)}>
                <Pencil aria-hidden /> Edit
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ),
      });
    return entries;
  }, [canManage, directory, setEditing, sort]);

  if (results.error instanceof ApiError && results.error.status === 403)
    return <ForbiddenState />;

  return (
    <section className="min-w-0 space-y-6">
      <RecordListHeading
        title={title}
        total={results.data?.meta.totalItems}
        description={
          directory === 'vendors'
            ? 'Manage suppliers and their contact details.'
            : 'Manage mechanics and their contact details.'
        }
      >
        {canManage && (
          <Button
            ref={createButton}
            data-tour="directory-create"
            onClick={(event) => {
              opener.current = event.currentTarget;
              setEditing(null);
            }}
          >
            <Plus aria-hidden /> New {singular}
          </Button>
        )}
      </RecordListHeading>
      <div
        data-tour="directory-filters"
        className="flex flex-wrap items-center gap-2"
      >
        <ListSearch
          value={query.get('q') ?? ''}
          onSearch={(value) => change('q', value)}
          label={'Search ' + directory}
          placeholder={
            directory === 'vendors' ? 'Search name or code' : 'Search name'
          }
        />
        <DataTableFacetedFilter
          title="Status"
          options={statuses}
          value={status}
          onChange={(value) => change('isActive', value || 'true')}
        />
        {(query.has('q') || status !== 'true') && (
          <Button
            variant="outline"
            onClick={() => {
              const next = new URLSearchParams(searchParams);
              for (const key of ['q', 'isActive', 'page']) next.delete(key);
              router.replace(next.size ? path + '?' + next.toString() : path, {
                scroll: false,
              });
            }}
          >
            Clear filters
          </Button>
        )}
      </div>
      {results.isLoadingError ? (
        <ErrorState
          retry={() => void results.refetch()}
          requestId={
            results.error instanceof ApiError
              ? results.error.requestId
              : undefined
          }
        />
      ) : (
        <DataTable
          caption={title}
          columns={columns}
          rows={results.data?.data ?? []}
          rowId={(row) => row.id}
          isLoading={results.isPending}
          sorting={[{ id: sortField, desc: direction === 'desc' }]}
          onSortingChange={changeSort}
        />
      )}
      {results.data && (
        <DataTablePagination
          label={title + ' pages'}
          page={results.data.meta}
          pageSizes={pageSizes}
          onPageChange={(page) => change('page', String(page))}
          onPageSizeChange={(size) => change('pageSize', String(size))}
        />
      )}
      {editing !== undefined && (
        <DirectoryFormDialog
          directory={directory}
          record={editing}
          csrfToken={csrfToken}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            void cache.invalidateQueries({ queryKey: [directory, 'list'] });
          }}
          returnFocus={() =>
            (opener.current?.isConnected
              ? opener.current
              : createButton.current
            )?.focus()
          }
        />
      )}
    </section>
  );
}

const vendorCodeColumn: ColumnDef<DirectoryRecord> = {
  id: 'code',
  enableSorting: true,
  header: ({ column }) => (
    <DataTableColumnHeader column={column} title="Code" />
  ),
  cell: ({ row }) =>
    'code' in row.original ? (
      <span className="font-mono">{row.original.code}</span>
    ) : null,
};
