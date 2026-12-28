'use client';

import { useQuery } from '@tanstack/react-query';
import type { SortingState } from '@tanstack/react-table';
import type { ColumnDef } from '@/components/data-table';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import { RecordListHeading } from '@/components/record-list-heading';
import { DataTable } from '@/components/data-table';
import { DataTableColumnHeader } from '@/components/data-table-column-header';
import { DataTableFacetedFilter } from '@/components/data-table-faceted-filter';
import { DataTablePagination } from '@/components/data-table-pagination';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
} from '@/components/page-states';
import { ListSearch } from '@/components/list-search';
import { Button } from '@/components/ui/button';
import { listAllLookups, lookupKeys } from '@/features/lookups/api';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError } from '@/lib/api-client';
import {
  driverKeys,
  driverName,
  driversPageSizes,
  driversPath,
  driversQuery,
  driverUrl,
  licenseStatusLabels,
  licenseTypeLabels,
  listDrivers,
} from './api';
import type { Driver, LicenseStatus } from './api';
import { AddDriverDialog } from './driver-form-dialog';
import { DriverRowActions } from './driver-row-actions';
import { DriverStatusText, LicenseStatusBadge } from './license-status-badge';

const FILTER_KEYS = ['q', 'isActive', 'licenseStatus', 'partnerId'];
const DEFAULT_SORT = 'lastName:asc';
const SORT_FIELDS: Record<string, string> = {
  name: 'lastName',
  license: 'licenseExpiresOn',
};
const STATUS_OPTIONS = [
  { value: 'true', label: 'Active' },
  { value: 'false', label: 'Inactive' },
];
const LICENSE_OPTIONS = (
  Object.keys(licenseStatusLabels) as LicenseStatus[]
).map((value) => ({ value, label: licenseStatusLabels[value] }));
const dash = <span className="text-muted-foreground">—</span>;

export function sortingFromQuery(sort: string | null): SortingState {
  const [field, direction] = (sort || DEFAULT_SORT).split(':');
  const id = Object.keys(SORT_FIELDS).find((key) => SORT_FIELDS[key] === field);
  return id ? [{ id, desc: direction === 'desc' }] : [];
}

export function queryFromSorting(sorting: SortingState): string {
  const [first] = sorting;
  const field = first && SORT_FIELDS[first.id];
  if (!field) return '';
  const sort = field + ':' + (first.desc ? 'desc' : 'asc');
  return sort === DEFAULT_SORT ? '' : sort;
}

const baseColumns: ColumnDef<Driver>[] = [
  {
    id: 'name',
    enableSorting: true,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Name" />
    ),
    cell: ({ row: { original: driver } }) => (
      <Link
        href={driverUrl(driver.id)}
        className="rounded-[4px] font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {driverName(driver)}
      </Link>
    ),
  },
  {
    id: 'partner',
    header: 'Partner',
    cell: ({ row }) => row.original.partner?.name ?? dash,
  },
  {
    id: 'licenseNumber',
    header: 'License number',
    cell: ({ row }) => (
      <span className="font-mono">{row.original.licenseNumber}</span>
    ),
  },
  {
    id: 'licenseType',
    header: 'Type',
    cell: ({ row }) => licenseTypeLabels[row.original.licenseType],
  },
  {
    id: 'license',
    enableSorting: true,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="License" />
    ),
    cell: ({ row }) => <LicenseStatusBadge driver={row.original} />,
  },
  {
    id: 'status',
    header: 'Status',
    cell: ({ row }) => <DriverStatusText isActive={row.original.isActive} />,
  },
];

function usePartnerOptions() {
  const query = useQuery({
    queryKey: lookupKeys.list('PARTNER', false),
    queryFn: ({ signal }) => listAllLookups('PARTNER', { signal }),
    retry: false,
    staleTime: 60_000,
  });
  return (query.data ?? []).map(({ id, name }) => ({ value: id, label: name }));
}

const DRIVERS_TUTORIAL = [
  {
    target: 'driver-create',
    title: 'Add a driver',
    body: 'Record the person and their license. You can create their login afterwards.',
  },
  {
    target: 'drivers-filters',
    title: 'Narrow the list',
    body: 'Search a name or license number, or filter by status, license, or partner.',
  },
];

/** `/drivers`: search, filters, sort, and paging live in the URL (US-25). */
export function DriversList({
  canCreate,
  canUpdate,
  canAssign = false,
  csrfToken,
}: {
  canCreate: boolean;
  canUpdate: boolean;
  canAssign?: boolean;
  csrfToken: string;
}) {
  useTutorial({
    id: 'page:drivers',
    label: 'This page',
    steps: DRIVERS_TUTORIAL,
  });
  const params = driversQuery(useSearchParams());
  const router = useRouter();
  const columns = useMemo<ColumnDef<Driver>[]>(
    () => [
      ...baseColumns,
      {
        id: 'actions',
        header: () => <span className="sr-only">Actions</span>,
        meta: { className: 'w-14 px-2 text-right' },
        cell: ({ row }) => (
          <DriverRowActions
            driver={row.original}
            csrfToken={csrfToken}
            canUpdate={canUpdate}
            canAssign={canAssign}
          />
        ),
      },
    ],
    [canAssign, csrfToken, canUpdate],
  );
  const hasFilters = FILTER_KEYS.some((key) => params.has(key));
  const query = params.toString();
  const drivers = useQuery({
    queryKey: driverKeys.list(query),
    queryFn: ({ signal }) => listDrivers(query, signal),
    retry: false,
    staleTime: 30_000,
  });
  const partners = usePartnerOptions();

  function replace(next: URLSearchParams): void {
    const search = driversQuery(next).toString();
    router.replace(search ? driversPath + '?' + search : driversPath, {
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

  if (drivers.error instanceof ApiError && drivers.error.status === 403)
    return <ForbiddenState />;
  const page = drivers.data?.meta;
  const clearButton = hasFilters && (
    <Button variant="outline" onClick={clearFilters}>
      Clear filters
    </Button>
  );

  return (
    <section className="min-w-0 space-y-6">
      <RecordListHeading
        title="Drivers"
        total={page?.totalItems}
        description="Review driver records, license details, and current vehicle assignments."
      >
        {canCreate && <AddDriverDialog csrfToken={csrfToken} />}
      </RecordListHeading>
      <div
        role="group"
        aria-label="Driver filters"
        data-tour="drivers-filters"
        className="flex flex-wrap items-center gap-2"
      >
        <ListSearch
          value={params.get('q') ?? ''}
          onSearch={(value) => change('q', value)}
          label="Search drivers"
          placeholder="Search name or license number"
          maxLength={100}
        />
        <DataTableFacetedFilter
          title="Status"
          options={STATUS_OPTIONS}
          value={params.get('isActive') ?? ''}
          onChange={(value) => change('isActive', value)}
        />
        <DataTableFacetedFilter
          title="License"
          options={LICENSE_OPTIONS}
          value={params.get('licenseStatus') ?? ''}
          onChange={(value) => change('licenseStatus', value)}
        />
        <DataTableFacetedFilter
          title="Partner"
          options={partners}
          value={params.get('partnerId') ?? ''}
          onChange={(value) => change('partnerId', value)}
        />
        {clearButton}
      </div>
      {drivers.isLoadingError ? (
        <ErrorState
          retry={() => void drivers.refetch()}
          requestId={
            drivers.error instanceof ApiError
              ? drivers.error.requestId
              : undefined
          }
        />
      ) : drivers.data && !drivers.data.data.length ? (
        <EmptyState
          title={
            hasFilters ? 'No drivers match these filters' : 'No drivers yet.'
          }
          description={
            hasFilters || !canCreate ? undefined : 'Add the first one.'
          }
          action={clearButton}
        />
      ) : (
        <DataTable
          caption="Drivers"
          columns={columns}
          rows={drivers.data?.data ?? []}
          rowId={(driver) => driver.id}
          isLoading={drivers.isPending}
          sorting={sortingFromQuery(params.get('sort'))}
          onSortingChange={(sorting) =>
            change('sort', queryFromSorting(sorting))
          }
        />
      )}
      {page && (
        <DataTablePagination
          label="Driver pages"
          page={page}
          pageSizes={driversPageSizes}
          onPageChange={(target) => change('page', String(target))}
          onPageSizeChange={(size) => change('pageSize', String(size))}
        />
      )}
    </section>
  );
}
