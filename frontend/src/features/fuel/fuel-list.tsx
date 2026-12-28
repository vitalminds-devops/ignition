'use client';

import { useQuery } from '@tanstack/react-query';
import type { SortingState } from '@tanstack/react-table';
import type { ColumnDef } from '@/components/data-table';
import { ArrowUpRight, Ellipsis, Pencil, ReceiptText } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';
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
import { StatusBadge } from '@/components/status-badge';
import { ListSearch } from '@/components/list-search';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { driverKeys, driverName, listDrivers } from '@/features/drivers/api';
import { listAllLookups, lookupKeys } from '@/features/lookups/api';
import type { LookupType } from '@/features/lookups/api';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { listVehicles, vehicleKeys } from '@/features/vehicles/api';
import { ApiError } from '@/lib/api-client';
import {
  formatLiters,
  formatManilaDate,
  formatMoney,
  formatOdometer,
} from '@/lib/formatters';
import {
  consumerLabel,
  fuelKeys,
  fuelPageSizes,
  fuelPath,
  fuelQuery,
  listFuelEntries,
} from './api';
import type { FuelEntry, FuelTotals } from './api';
import {
  AddFuelDialog,
  AddInvoiceDialog,
  EditFuelDialog,
} from './fuel-dialogs';

const FILTER_KEYS = [
  'q',
  'consumerType',
  'vehicleId',
  'containerId',
  'departmentId',
  'siteAreaId',
  'fuelStationId',
  'driverId',
  'missingInvoice',
  'from',
  'to',
];
const DEFAULT_SORT = 'purchaseDate:desc';
const SORT_FIELDS: Record<string, string> = {
  date: 'purchaseDate',
  liters: 'liters',
  actual: 'actualAmount',
};
const CONSUMER_OPTIONS = [
  { value: 'VEHICLE', label: 'Vehicle' },
  { value: 'CONTAINER', label: 'Container' },
];
// shortcut: filter pickers list the first 100 of each; add server search past that.
const OPTION_QUERY = 'pageSize=100';
const dash = <span className="text-muted-foreground">—</span>;
const mono = 'font-mono';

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

const baseColumns: ColumnDef<FuelEntry>[] = [
  {
    id: 'date',
    enableSorting: true,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Date" />
    ),
    cell: ({ row }) => (
      <Link
        href={`${fuelPath}/${row.original.id}`}
        className="rounded-[4px] font-medium whitespace-nowrap hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {formatManilaDate(row.original.purchaseDate)}
      </Link>
    ),
  },
  {
    id: 'consumer',
    header: 'Consumer',
    cell: ({ row: { original } }) =>
      original.vehicle ? (
        <PlateChip>{original.vehicle.plateNumber}</PlateChip>
      ) : (
        original.container?.name
      ),
  },
  {
    id: 'odometer',
    header: 'Odometer',
    meta: { className: 'text-right' },
    cell: ({ row }) =>
      row.original.odometer ? (
        <span className={mono}>{formatOdometer(row.original.odometer)}</span>
      ) : (
        dash
      ),
  },
  {
    id: 'liters',
    enableSorting: true,
    meta: { className: 'text-right' },
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Liters" />
    ),
    cell: ({ row }) => (
      <span className={mono}>{formatLiters(row.original.liters)}</span>
    ),
  },
  {
    id: 'actual',
    enableSorting: true,
    meta: { className: 'text-right' },
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Actual amount" />
    ),
    cell: ({ row }) => (
      <span className={mono}>{formatMoney(row.original.actualAmount)}</span>
    ),
  },
  {
    id: 'price',
    header: 'Price/L',
    meta: { className: 'text-right' },
    cell: ({ row }) => (
      <span className={mono}>{formatMoney(row.original.pricePerLiter)}</span>
    ),
  },
  {
    id: 'po',
    header: 'PO no.',
    cell: ({ row }) => <span className={mono}>{row.original.poNumber}</span>,
  },
  {
    id: 'invoice',
    header: 'Invoice',
    cell: ({ row }) =>
      row.original.salesInvoice ? (
        <span className={mono}>{row.original.salesInvoice}</span>
      ) : (
        <StatusBadge tone="warning">Missing</StatusBadge>
      ),
  },
  {
    id: 'department',
    header: 'Department',
    cell: ({ row }) => row.original.department.name,
  },
];

/** The list columns; a vehicle's own Fuel tab leaves out the consumer. */
export function fuelColumns({
  csrfToken,
  canUpdate,
  withConsumer = true,
}: {
  csrfToken: string;
  canUpdate: boolean;
  withConsumer?: boolean;
}): ColumnDef<FuelEntry>[] {
  return [
    ...baseColumns.filter(({ id }) => withConsumer || id !== 'consumer'),
    {
      id: 'actions',
      header: () => <span className="sr-only">Actions</span>,
      meta: { className: 'w-14 px-2 text-right' },
      cell: ({ row }) => (
        <FuelRowActions
          entry={row.original}
          csrfToken={csrfToken}
          canUpdate={canUpdate}
        />
      ),
    },
  ];
}

function FuelRowActions({
  entry,
  csrfToken,
  canUpdate,
}: {
  entry: FuelEntry;
  csrfToken: string;
  canUpdate: boolean;
}) {
  const [dialog, setDialog] = useState<'edit' | 'invoice' | null>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  function focusMenuButton(): void {
    menuButton.current?.focus();
  }
  const control = (name: 'edit' | 'invoice') => ({
    open: dialog === name,
    onOpenChange: (open: boolean) => setDialog(open ? name : null),
  });
  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            ref={menuButton}
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${consumerLabel(entry)} on ${formatManilaDate(entry.purchaseDate)}`}
          >
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          {canUpdate && (
            <DropdownMenuItem onSelect={() => setDialog('edit')}>
              <Pencil aria-hidden /> Edit
            </DropdownMenuItem>
          )}
          {canUpdate && !entry.salesInvoice && (
            <DropdownMenuItem onSelect={() => setDialog('invoice')}>
              <ReceiptText aria-hidden /> Add invoice
            </DropdownMenuItem>
          )}
          {canUpdate && <DropdownMenuSeparator />}
          <DropdownMenuItem asChild>
            <Link href={`${fuelPath}/${entry.id}`}>
              <ArrowUpRight aria-hidden /> View details
            </Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {canUpdate && (
        <>
          <EditFuelDialog
            entry={entry}
            csrfToken={csrfToken}
            {...control('edit')}
            returnFocus={focusMenuButton}
          />
          <AddInvoiceDialog
            entry={entry}
            csrfToken={csrfToken}
            {...control('invoice')}
            returnFocus={focusMenuButton}
          />
        </>
      )}
    </>
  );
}

function useLookupFilter(type: LookupType) {
  const query = useQuery({
    queryKey: lookupKeys.list(type, false),
    queryFn: ({ signal }) => listAllLookups(type, { signal }),
    retry: false,
    staleTime: 60_000,
  });
  return (query.data ?? []).map(({ id, name }) => ({ value: id, label: name }));
}

function useFilterOptions() {
  const vehicles = useQuery({
    queryKey: vehicleKeys.list(OPTION_QUERY),
    queryFn: ({ signal }) => listVehicles(OPTION_QUERY, signal),
    retry: false,
    staleTime: 60_000,
  });
  const drivers = useQuery({
    queryKey: driverKeys.list(OPTION_QUERY),
    queryFn: ({ signal }) => listDrivers(OPTION_QUERY, signal),
    retry: false,
    staleTime: 60_000,
  });
  return {
    vehicles: (vehicles.data?.data ?? []).map(({ id, plateNumber }) => ({
      value: id,
      label: plateNumber,
    })),
    drivers: (drivers.data?.data ?? []).map((driver) => ({
      value: driver.id,
      label: driverName(driver),
    })),
    containers: useLookupFilter('CONTAINER'),
    departments: useLookupFilter('DEPARTMENT'),
    siteAreas: useLookupFilter('SITE_AREA'),
    stations: useLookupFilter('FUEL_STATION'),
  };
}

export function TotalsStrip({ totals }: { totals?: FuelTotals }) {
  const items = [
    ['Liters', totals && formatLiters(totals.liters)],
    ['PO amount', totals && formatMoney(totals.poAmount)],
    ['Actual amount', totals && formatMoney(totals.actualAmount)],
  ] as const;
  return (
    <Card className="px-5 py-4" data-tour="fuel-totals">
      <dl
        aria-label="Totals for these filters"
        className="grid gap-4 sm:grid-cols-3"
      >
        {items.map(([label, value]) => (
          <div key={label} className="grid gap-1">
            <dt className="text-[13px] text-muted-foreground">{label}</dt>
            <dd className="font-mono text-lg font-semibold">{value ?? '—'}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

const FUEL_TUTORIAL = [
  {
    target: 'fuel-create',
    title: 'Record a fuel purchase',
    body: 'Charge it to a vehicle or a container, with its PO and invoice.',
  },
  {
    target: 'fuel-filters',
    title: 'Narrow the list',
    body: 'Search a PO number or invoice, pick dates, or show only entries missing an invoice.',
  },
  {
    target: 'fuel-totals',
    title: 'Check the totals',
    body: 'Liters and amounts add up every entry that matches the filters, not just this page.',
  },
];

/** `/fuel`: filters in the URL, totals for every match (AC-16.1). */
export function FuelList({
  canCreate,
  canUpdate,
  csrfToken,
}: {
  canCreate: boolean;
  canUpdate: boolean;
  csrfToken: string;
}) {
  useTutorial({ id: 'page:fuel', label: 'This page', steps: FUEL_TUTORIAL });
  const params = fuelQuery(useSearchParams());
  const router = useRouter();
  const query = params.toString();
  const hasFilters = FILTER_KEYS.some((key) => params.has(key));
  const entries = useQuery({
    queryKey: fuelKeys.list(query),
    queryFn: ({ signal }) => listFuelEntries(query, signal),
    retry: false,
  });
  const options = useFilterOptions();
  const columns = useMemo(
    () => fuelColumns({ csrfToken, canUpdate }),
    [csrfToken, canUpdate],
  );

  function replace(next: URLSearchParams): void {
    const search = fuelQuery(next).toString();
    router.replace(search ? fuelPath + '?' + search : fuelPath, {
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

  const error = entries.error instanceof ApiError ? entries.error : undefined;
  if (error?.status === 403) return <ForbiddenState />;
  const meta = entries.data?.meta as
    | (NonNullable<typeof entries.data>['meta'] & { totals?: FuelTotals })
    | undefined;
  const clearButton = hasFilters && (
    <Button variant="outline" onClick={clearFilters}>
      Clear filters
    </Button>
  );
  const facet = (
    title: string,
    key: string,
    list: { value: string; label: string }[],
  ) => (
    <DataTableFacetedFilter
      title={title}
      options={list}
      value={params.get(key) ?? ''}
      onChange={(value) => change(key, value)}
    />
  );

  return (
    <section className="min-w-0 space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Fuel</h1>
          <p className="text-muted-foreground">
            {params.has('from') || params.has('to')
              ? 'Fuel purchases in the chosen range.'
              : 'Fuel purchases this month.'}
          </p>
        </div>
        {canCreate && <AddFuelDialog csrfToken={csrfToken} />}
      </header>
      <div
        role="group"
        aria-label="Fuel filters"
        data-tour="fuel-filters"
        className="flex flex-wrap items-end gap-2"
      >
        <ListSearch
          value={params.get('q') ?? ''}
          onSearch={(value) => change('q', value)}
          label="Search PO number or invoice"
          placeholder="Search PO number or invoice"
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
        <div className="flex h-10 items-center gap-2 px-1">
          <Switch
            id="missing-invoice"
            checked={params.get('missingInvoice') === 'true'}
            onCheckedChange={(checked) =>
              change('missingInvoice', checked ? 'true' : '')
            }
          />
          <Label htmlFor="missing-invoice">Missing invoice</Label>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {facet('Consumer', 'consumerType', CONSUMER_OPTIONS)}
        {facet('Vehicle', 'vehicleId', options.vehicles)}
        {facet('Container', 'containerId', options.containers)}
        {facet('Department', 'departmentId', options.departments)}
        {facet('Site area', 'siteAreaId', options.siteAreas)}
        {facet('Station', 'fuelStationId', options.stations)}
        {facet('Driver', 'driverId', options.drivers)}
        {clearButton}
      </div>
      {!entries.isLoadingError && <TotalsStrip totals={meta?.totals} />}
      {entries.isLoadingError ? (
        <ErrorState
          retry={() => void entries.refetch()}
          requestId={error?.requestId}
        />
      ) : entries.data && !entries.data.data.length ? (
        <EmptyState
          title={
            hasFilters
              ? 'No fuel entries match these filters'
              : 'No fuel entries this month.'
          }
          action={clearButton}
        />
      ) : (
        <DataTable
          caption="Fuel entries"
          columns={columns}
          rows={entries.data?.data ?? []}
          rowId={(row) => row.id}
          isLoading={entries.isPending}
          sorting={sortingFromQuery(params.get('sort'))}
          onSortingChange={(sorting) =>
            change('sort', queryFromSorting(sorting))
          }
        />
      )}
      {meta && (
        <DataTablePagination
          label="Fuel entry pages"
          page={meta}
          pageSizes={fuelPageSizes}
          onPageChange={(target) => change('page', String(target))}
          onPageSizeChange={(size) => change('pageSize', String(size))}
        />
      )}
    </section>
  );
}
