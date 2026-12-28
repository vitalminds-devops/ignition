'use client';

import { useQuery } from '@tanstack/react-query';
import type { SortingState } from '@tanstack/react-table';
import type { ColumnDef } from '@/components/data-table';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import { RecordListHeading } from '@/components/record-list-heading';
import { DataTable } from '@/components/data-table';
import { DataTableColumnHeader } from '@/components/data-table-column-header';
import { DataTableFacetedFilter } from '@/components/data-table-faceted-filter';
import { DataTablePagination } from '@/components/data-table-pagination';
import { DatePicker } from '@/components/forms/date-picker';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
} from '@/components/page-states';
import { PlateChip } from '@/components/plate-chip';
import { ListSearch } from '@/components/list-search';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { recordName } from '@/features/maintenance-directory/directory';
import type { DirectoryRecord } from '@/features/maintenance-directory/directory';
import { allOptions } from '@/features/spare-parts/api';
import { listVehicles, vehicleKeys } from '@/features/vehicles/api';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError } from '@/lib/api-client';
import { formatManilaDate, formatMoney } from '@/lib/formatters';
import {
  JOB_ORDER_STATUSES,
  jobOrderKeys,
  jobOrderPageSizes,
  jobOrderQuery,
  jobOrdersPath,
  jobOrderUrl,
  listJobOrders,
  SERVICE_TYPES,
} from './api';
import type { JobOrderListItem } from './api';
import { JobOrderStatusBadge } from './job-order-status-badge';
import { JobOrderRowActions } from './job-order-actions';

const FILTER_KEYS = [
  'q',
  'status',
  'serviceType',
  'vehicleId',
  'mechanicId',
  'from',
  'to',
];
const DEFAULT_SORT = 'dateRequested:desc';
const SORT_FIELDS: Record<string, string> = {
  number: 'number',
  date: 'dateRequested',
  total: 'totalCost',
};
// shortcut: filter pickers list the first 100 vehicles; add server search past that.
const VEHICLE_OPTIONS = 'pageSize=100';
const dash = <span className="text-muted-foreground">—</span>;

function sortingFromQuery(sort: string | null): SortingState {
  const [field, direction] = (sort || DEFAULT_SORT).split(':');
  const id = Object.keys(SORT_FIELDS).find((key) => SORT_FIELDS[key] === field);
  return id ? [{ id, desc: direction === 'desc' }] : [];
}

function queryFromSorting(sorting: SortingState): string {
  const [first] = sorting;
  const field = first && SORT_FIELDS[first.id];
  if (!field) return '';
  const sort = field + ':' + (first.desc ? 'desc' : 'asc');
  return sort === DEFAULT_SORT ? '' : sort;
}

function columns(csrfToken: string): ColumnDef<JobOrderListItem>[] {
  return [
    {
      id: 'number',
      enableSorting: true,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Number" />
      ),
      cell: ({ row }) => (
        <Link
          href={jobOrderUrl(row.original.id)}
          className="rounded-[4px] font-mono font-medium whitespace-nowrap hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {row.original.number}
        </Link>
      ),
    },
    {
      id: 'vehicle',
      header: 'Vehicle',
      cell: ({ row }) => (
        <PlateChip>{row.original.vehicle.plateNumber}</PlateChip>
      ),
    },
    {
      id: 'type',
      header: 'Type',
      cell: ({ row }) => SERVICE_TYPES[row.original.serviceType],
    },
    {
      id: 'status',
      header: 'Status',
      cell: ({ row }) => <JobOrderStatusBadge status={row.original.status} />,
    },
    {
      id: 'mechanic',
      header: 'Mechanic',
      cell: ({ row }) => row.original.mechanic?.name ?? dash,
    },
    {
      id: 'date',
      enableSorting: true,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Requested" />
      ),
      cell: ({ row }) => (
        <span className="whitespace-nowrap">
          {formatManilaDate(row.original.dateRequested)}
        </span>
      ),
    },
    {
      id: 'total',
      enableSorting: true,
      meta: { className: 'text-right' },
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Total" />
      ),
      cell: ({ row }) => (
        <span className="font-mono">{formatMoney(row.original.totalCost)}</span>
      ),
    },
    {
      id: 'actions',
      header: () => <span className="sr-only">Actions</span>,
      meta: { className: 'w-14 px-2 text-right' },
      cell: ({ row }) => (
        <JobOrderRowActions order={row.original} csrfToken={csrfToken} />
      ),
    },
  ];
}

function useFilterOptions() {
  const vehicles = useQuery({
    queryKey: vehicleKeys.list(VEHICLE_OPTIONS),
    queryFn: ({ signal }) => listVehicles(VEHICLE_OPTIONS, signal),
    retry: false,
    staleTime: 60_000,
  });
  const mechanics = useQuery({
    queryKey: ['mechanics', 'filter'],
    queryFn: ({ signal }) =>
      allOptions<DirectoryRecord>('/mechanics', {}, signal),
    retry: false,
    staleTime: 60_000,
  });
  return {
    vehicles: (vehicles.data?.data ?? []).map(({ id, plateNumber }) => ({
      value: id,
      label: plateNumber,
    })),
    mechanics: (mechanics.data ?? []).map((mechanic) => ({
      value: mechanic.id,
      label: recordName(mechanic),
    })),
  };
}

const JOB_ORDERS_TUTORIAL = [
  {
    target: 'job-order-create',
    title: 'Create a job order',
    body: 'Start a repair or maintenance request. It stays a draft until you submit it for approval.',
  },
  {
    target: 'job-orders-approval',
    title: 'See what needs your approval',
    body: 'Switch to the job orders waiting for you to approve or return.',
  },
  {
    target: 'job-orders-status',
    title: 'Filter by status',
    body: 'Show job orders at one step, from Draft to Completed.',
  },
  {
    target: 'job-orders-filters',
    title: 'Find a job order',
    body: 'Search a JO number or complaint, or pick a date range.',
  },
];

/** `/job-orders`: filters, tab, sort, and page live in the URL (US-24, AC-19.2). */
export function JobOrdersList({
  canCreate,
  canApprove,
  csrfToken,
}: {
  canCreate: boolean;
  canApprove: boolean;
  csrfToken: string;
}) {
  // Stable cells: new ones would remount every row, and each row registers tutorials.
  const tableColumns = useMemo(() => columns(csrfToken), [csrfToken]);
  useTutorial({
    id: 'page:job-orders',
    label: 'This page',
    steps: JOB_ORDERS_TUTORIAL,
  });
  const params = jobOrderQuery(useSearchParams());
  const router = useRouter();
  const query = params.toString();
  const isAwaiting = params.get('awaitingMyApproval') === 'true';
  const hasFilters = FILTER_KEYS.some((key) => params.has(key));
  const orders = useQuery({
    queryKey: jobOrderKeys.list(query),
    queryFn: ({ signal }) => listJobOrders(query, signal),
    retry: false,
  });
  const options = useFilterOptions();

  function replace(next: URLSearchParams): void {
    const search = jobOrderQuery(next).toString();
    router.replace(search ? jobOrdersPath + '?' + search : jobOrdersPath, {
      scroll: false,
    });
  }

  function change(key: string, value: string): void {
    if (key !== 'page') params.delete('page');
    if (value) params.set(key, value);
    else params.delete(key);
    replace(params);
  }

  function clearFilters(): void {
    for (const key of [...FILTER_KEYS, 'page']) params.delete(key);
    replace(params);
  }

  const error = orders.error instanceof ApiError ? orders.error : undefined;
  if (error?.status === 403) return <ForbiddenState />;
  const clearButton = hasFilters && (
    <Button variant="outline" onClick={clearFilters}>
      Clear filters
    </Button>
  );
  const facet = (
    title: string,
    key: string,
    list: readonly { value: string; label: string }[],
  ) => (
    <DataTableFacetedFilter
      title={title}
      options={list}
      value={params.get(key) ?? ''}
      onChange={(value) => change(key, value)}
    />
  );
  const status = params.get('status') ?? '';
  const emptyTitle = hasFilters
    ? 'No job orders match these filters'
    : isAwaiting
      ? 'Nothing is waiting for your approval.'
      : 'No job orders yet.';

  const tab = isAwaiting ? 'awaiting' : 'all';
  const list = (
    <>
      {!isAwaiting && (
        <div
          role="group"
          aria-label="Status"
          data-tour="job-orders-status"
          className="flex flex-wrap items-center gap-2"
        >
          {[
            ['', 'All statuses'] as const,
            ...Object.entries(JOB_ORDER_STATUSES).map(
              ([value, { label }]) => [value, label] as const,
            ),
          ].map(([value, label]) => (
            <Button
              key={value || 'all'}
              size="sm"
              variant={status === value ? 'default' : 'outline'}
              aria-pressed={status === value}
              onClick={() => change('status', value)}
            >
              {label}
            </Button>
          ))}
        </div>
      )}
      <div
        role="group"
        aria-label="Job order filters"
        data-tour="job-orders-filters"
        className="flex flex-wrap items-end gap-2"
      >
        <ListSearch
          value={params.get('q') ?? ''}
          onSearch={(value) => change('q', value)}
          label="Search number or complaint"
          placeholder="Search number or complaint"
          maxLength={50}
          className="sm:w-64"
        />
        <div className="w-40">
          <DatePicker
            label="From"
            value={params.get('from')}
            max={params.get('to') ?? undefined}
            onChange={(value) => change('from', value ?? '')}
          />
        </div>
        <div className="w-40">
          <DatePicker
            label="To"
            value={params.get('to')}
            min={params.get('from') ?? undefined}
            onChange={(value) => change('to', value ?? '')}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {facet(
          'Type',
          'serviceType',
          Object.entries(SERVICE_TYPES).map(([value, label]) => ({
            value,
            label,
          })),
        )}
        {facet('Vehicle', 'vehicleId', options.vehicles)}
        {facet('Mechanic', 'mechanicId', options.mechanics)}
        {clearButton}
      </div>
      {orders.isLoadingError ? (
        <ErrorState
          retry={() => void orders.refetch()}
          requestId={error?.requestId}
        />
      ) : orders.data && !orders.data.data.length ? (
        <EmptyState title={emptyTitle} action={clearButton} />
      ) : (
        <DataTable
          caption="Job orders"
          columns={tableColumns}
          rows={orders.data?.data ?? []}
          rowId={(row) => row.id}
          isLoading={orders.isPending}
          sorting={sortingFromQuery(params.get('sort'))}
          onSortingChange={(sorting) =>
            change('sort', queryFromSorting(sorting))
          }
        />
      )}
      {orders.data && (
        <DataTablePagination
          label="Job order pages"
          page={orders.data.meta}
          pageSizes={jobOrderPageSizes}
          onPageChange={(target) => change('page', String(target))}
          onPageSizeChange={(size) => change('pageSize', String(size))}
        />
      )}
    </>
  );

  return (
    <section className="min-w-0 space-y-6">
      <RecordListHeading
        title="Job orders"
        total={orders.data?.meta.totalItems}
        description="Repair and maintenance requests and their approval."
      >
        {canCreate && (
          <Button asChild data-tour="job-order-create">
            <Link href={jobOrdersPath + '/new'}>
              <Plus aria-hidden /> New job order
            </Link>
          </Button>
        )}
      </RecordListHeading>
      {canApprove ? (
        <Tabs
          value={tab}
          onValueChange={(value) =>
            change('awaitingMyApproval', value === 'awaiting' ? 'true' : '')
          }
          className="gap-6"
        >
          <TabsList data-tour="job-orders-approval">
            <TabsTrigger value="all">All job orders</TabsTrigger>
            <TabsTrigger value="awaiting">Awaiting my approval</TabsTrigger>
          </TabsList>
          <TabsContent
            value={tab}
            className="space-y-6 rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
          >
            {list}
          </TabsContent>
        </Tabs>
      ) : (
        list
      )}
    </section>
  );
}
