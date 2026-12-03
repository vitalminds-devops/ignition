'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import { DataTable } from '@/components/data-table';
import { DataTableColumnHeader } from '@/components/data-table-column-header';
import { DataTableFacetedFilter } from '@/components/data-table-faceted-filter';
import { DataTablePagination } from '@/components/data-table-pagination';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
} from '@/components/page-states';
import { PlateChip } from '@/components/plate-chip';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { listAllLookups, lookupKeys } from '@/features/lookups/api';
import type { LookupType } from '@/features/lookups/api';
import { ApiError } from '@/lib/api-client';
import { formatOdometer } from '@/lib/formatters';
import {
  listVehicles,
  vehicleKeys,
  vehiclesPageSizes,
  vehiclesPath,
  vehiclesQuery,
  vehicleStatusLabels,
  vehicleStatuses,
} from './api';
import { AddVehicleDialog } from './vehicle-form-dialog';
import { VehicleRowActions } from './vehicle-row-actions';
import type { Vehicle } from './api';
import { VehicleStatusBadge } from './vehicle-status-badge';
import { ComplianceBadge } from '@/features/compliance/compliance-badge';

const FILTER_KEYS = [
  'q',
  'status',
  'compliance',
  'categoryId',
  'companyId',
  'partnerId',
];
const COMPLIANCE_OPTIONS = [
  { value: 'COMPLIANT', label: 'Compliant' },
  { value: 'EXPIRING_SOON', label: 'Expiring soon' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'MISSING', label: 'Missing' },
];
const DEFAULT_SORT = 'plateNumber:asc';
const SORT_FIELDS: Record<string, string> = {
  plate: 'plateNumber',
  vehicle: 'brand',
  status: 'status',
};
const STATUS_OPTIONS = vehicleStatuses.map((value) => ({
  value,
  label: vehicleStatusLabels[value],
}));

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

const plateColumn: ColumnDef<Vehicle> = {
  id: 'plate',
  enableSorting: true,
  header: ({ column }) => (
    <DataTableColumnHeader column={column} title="Plate" />
  ),
  cell: ({ row: { original: vehicle } }) => (
    <Link
      href={vehiclesPath + '/' + vehicle.id}
      className="rounded-[4px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <PlateChip>{vehicle.plateNumber}</PlateChip>
    </Link>
  ),
};
const vehicleColumn: ColumnDef<Vehicle> = {
  id: 'vehicle',
  enableSorting: true,
  header: ({ column }) => (
    <DataTableColumnHeader column={column} title="Vehicle" />
  ),
  cell: ({ row }) => row.original.brand + ' ' + row.original.model,
};
const dash = <span className="text-muted-foreground">—</span>;

const companyColumns: ColumnDef<Vehicle>[] = [
  plateColumn,
  vehicleColumn,
  {
    id: 'category',
    header: 'Category',
    cell: ({ row }) => row.original.category?.name ?? dash,
  },
  {
    id: 'status',
    enableSorting: true,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Status" />
    ),
    cell: ({ row }) => <VehicleStatusBadge status={row.original.status} />,
  },
  {
    id: 'driver',
    header: 'Current driver',
    cell: ({ row }) => row.original.currentDriver?.name ?? dash,
  },
  {
    id: 'compliance',
    header: 'Compliance',
    cell: ({ row }) =>
      row.original.compliance ? (
        <ComplianceBadge overall={row.original.compliance.overall} />
      ) : (
        dash
      ),
  },
  {
    id: 'odometer',
    header: 'Odometer',
    meta: { className: 'text-right' },
    cell: ({ row }) =>
      row.original.latestOdometer ? (
        <span className="font-mono">
          {formatOdometer(row.original.latestOdometer)}
        </span>
      ) : (
        dash
      ),
  },
];

interface RowActionProps {
  csrfToken: string;
  canUpdate: boolean;
  canAssign: boolean;
  canRecordFuel: boolean;
  canCreateJobOrder: boolean;
}

function getActionsColumn(props: RowActionProps): ColumnDef<Vehicle> {
  return {
    id: 'actions',
    header: () => <span className="sr-only">Actions</span>,
    meta: { className: 'w-14 px-2 text-right' },
    cell: ({ row }) => <VehicleRowActions vehicle={row.original} {...props} />,
  };
}

const personalColumns: ColumnDef<Vehicle>[] = [
  plateColumn,
  vehicleColumn,
  {
    id: 'owner',
    header: 'Owner',
    cell: ({ row: { original } }) =>
      original.owner
        ? original.owner.firstName + ' ' + original.owner.lastName
        : dash,
  },
  {
    id: 'department',
    header: 'Department',
    cell: ({ row }) => row.original.owner?.department.name ?? dash,
  },
];

function useFilterOptions(type: LookupType) {
  const query = useQuery({
    queryKey: lookupKeys.list(type, false),
    queryFn: ({ signal }) => listAllLookups(type, { signal }),
    retry: false,
    staleTime: 60_000,
  });
  return (query.data ?? []).map(({ id, name }) => ({ value: id, label: name }));
}

/** `/vehicles`: Company and Personal tabs, with filters and paging in the URL. */
export function VehiclesList({
  canCreate,
  canUpdate,
  canAssign = false,
  canRecordFuel = false,
  canCreateJobOrder = false,
  csrfToken,
}: {
  canCreate: boolean;
  canUpdate: boolean;
  canAssign?: boolean;
  canRecordFuel?: boolean;
  canCreateJobOrder?: boolean;
  csrfToken: string;
}) {
  const params = vehiclesQuery(useSearchParams());
  const router = useRouter();
  const isPersonal = params.get('ownership') === 'PERSONAL';
  const columns = useMemo(
    () => [
      ...(isPersonal ? personalColumns : companyColumns),
      getActionsColumn({
        csrfToken,
        canUpdate,
        canAssign: canAssign ?? false,
        canRecordFuel: canRecordFuel ?? false,
        canCreateJobOrder: canCreateJobOrder ?? false,
      }),
    ],
    [
      isPersonal,
      csrfToken,
      canUpdate,
      canAssign,
      canRecordFuel,
      canCreateJobOrder,
    ],
  );
  const hasFilters = FILTER_KEYS.some((key) => params.has(key));
  const query = params.toString();
  const vehicles = useQuery({
    queryKey: vehicleKeys.list(query),
    queryFn: ({ signal }) => listVehicles(query, signal),
    retry: false,
    staleTime: 30_000,
  });
  const categories = useFilterOptions('VEHICLE_CATEGORY');
  const companies = useFilterOptions('VEHICLE_COMPANY');
  const partners = useFilterOptions('PARTNER');

  function replace(next: URLSearchParams): void {
    const search = vehiclesQuery(next).toString();
    router.replace(search ? vehiclesPath + '?' + search : vehiclesPath, {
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

  if (vehicles.error instanceof ApiError && vehicles.error.status === 403)
    return <ForbiddenState />;
  const page = vehicles.data?.meta;
  const clearButton = hasFilters && (
    <Button variant="outline" onClick={clearFilters}>
      Clear filters
    </Button>
  );

  return (
    <section className="min-w-0 space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Vehicles</h1>
          <p className="min-h-5 text-muted-foreground">
            {page &&
              page.totalItems +
                (page.totalItems === 1 ? ' vehicle' : ' vehicles') +
                (hasFilters ? ' match these filters' : '')}
          </p>
        </div>
        {canCreate && <AddVehicleDialog csrfToken={csrfToken} />}
      </header>
      <Tabs
        value={isPersonal ? 'PERSONAL' : 'COMPANY'}
        onValueChange={(value) =>
          replace(
            new URLSearchParams(
              value === 'PERSONAL' ? { ownership: value } : {},
            ),
          )
        }
      >
        <TabsList aria-label="Ownership">
          <TabsTrigger value="COMPANY">Company</TabsTrigger>
          <TabsTrigger value="PERSONAL">Personal</TabsTrigger>
        </TabsList>
        <TabsContent
          value={isPersonal ? 'PERSONAL' : 'COMPANY'}
          className="space-y-6"
        >
          <div
            role="group"
            aria-label="Vehicle filters"
            className="flex flex-wrap items-center gap-2"
          >
            <form
              key={params.get('q') ?? ''}
              role="search"
              onSubmit={(event) => {
                event.preventDefault();
                change(
                  'q',
                  String(
                    new FormData(event.currentTarget).get('q') ?? '',
                  ).trim(),
                );
              }}
              className="relative w-full sm:w-72"
            >
              <Input
                name="q"
                aria-label="Search vehicles"
                placeholder="Search plate, brand, or model"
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
            {!isPersonal && (
              <>
                <DataTableFacetedFilter
                  title="Status"
                  options={STATUS_OPTIONS}
                  value={params.get('status') ?? ''}
                  onChange={(value) => change('status', value)}
                />
                <DataTableFacetedFilter
                  title="Compliance"
                  options={COMPLIANCE_OPTIONS}
                  value={params.get('compliance') ?? ''}
                  onChange={(value) => change('compliance', value)}
                />
                <DataTableFacetedFilter
                  title="Category"
                  options={categories}
                  value={params.get('categoryId') ?? ''}
                  onChange={(value) => change('categoryId', value)}
                />
                <DataTableFacetedFilter
                  title="Company"
                  options={companies}
                  value={params.get('companyId') ?? ''}
                  onChange={(value) => change('companyId', value)}
                />
                <DataTableFacetedFilter
                  title="Partner"
                  options={partners}
                  value={params.get('partnerId') ?? ''}
                  onChange={(value) => change('partnerId', value)}
                />
              </>
            )}
            {clearButton}
          </div>
          {vehicles.isError ? (
            <ErrorState
              retry={() => void vehicles.refetch()}
              requestId={
                vehicles.error instanceof ApiError
                  ? vehicles.error.requestId
                  : undefined
              }
            />
          ) : vehicles.data && !vehicles.data.data.length ? (
            <EmptyState
              title={
                hasFilters
                  ? 'No vehicles match these filters'
                  : 'No vehicles yet'
              }
              description={hasFilters ? undefined : 'Register the first one.'}
              action={clearButton}
            />
          ) : (
            <DataTable
              caption={isPersonal ? 'Personal vehicles' : 'Company vehicles'}
              columns={columns}
              rows={vehicles.data?.data ?? []}
              rowId={(vehicle) => vehicle.id}
              isLoading={vehicles.isPending}
              sorting={sortingFromQuery(params.get('sort'))}
              onSortingChange={(sorting) =>
                change('sort', queryFromSorting(sorting))
              }
            />
          )}
          {page && (
            <DataTablePagination
              label="Vehicle pages"
              page={page}
              pageSizes={vehiclesPageSizes}
              onPageChange={(target) => change('page', String(target))}
              onPageSizeChange={(size) => change('pageSize', String(size))}
            />
          )}
        </TabsContent>
      </Tabs>
    </section>
  );
}
