'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import { RecordListHeading } from '@/components/record-list-heading';
import { DataTable } from '@/components/data-table';
import { DataTableFacetedFilter } from '@/components/data-table-faceted-filter';
import { DataTablePagination } from '@/components/data-table-pagination';
import { DatePicker } from '@/components/forms/date-picker';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
} from '@/components/page-states';
import { Button } from '@/components/ui/button';
import { driverKeys, driverName, listDrivers } from '@/features/drivers/api';
import { listVehicles, vehicleKeys } from '@/features/vehicles/api';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError } from '@/lib/api-client';
import {
  checklistKeys,
  checklistsPageSizes,
  checklistsPath,
  checklistsQuery,
  listChecklists,
} from './api';
import { checklistColumns } from './checklist-columns';

const FILTER_KEYS = [
  'vehicleId',
  'driverId',
  'status',
  'hasIssues',
  'overdue',
  'from',
  'to',
];
const STATUS_OPTIONS = [
  { value: 'OPEN', label: 'Open' },
  { value: 'COMPLETED', label: 'Completed' },
];
const ISSUE_OPTIONS = [{ value: 'true', label: 'Has issues' }];
const OVERDUE_OPTIONS = [{ value: 'true', label: 'Overdue' }];
// shortcut: filter pickers list the first 100 drivers and Company vehicles; add server search past that.
const DRIVER_QUERY = 'pageSize=100';
const VEHICLE_QUERY = 'ownership=COMPANY&pageSize=100';

function useFilterOptions() {
  const drivers = useQuery({
    queryKey: driverKeys.list(DRIVER_QUERY),
    queryFn: ({ signal }) => listDrivers(DRIVER_QUERY, signal),
    retry: false,
    staleTime: 60_000,
  });
  const vehicles = useQuery({
    queryKey: vehicleKeys.list(VEHICLE_QUERY),
    queryFn: ({ signal }) => listVehicles(VEHICLE_QUERY, signal),
    retry: false,
    staleTime: 60_000,
  });
  return {
    drivers: (drivers.data?.data ?? []).map((driver) => ({
      value: driver.id,
      label: driverName(driver),
    })),
    vehicles: (vehicles.data?.data ?? []).map((vehicle) => ({
      value: vehicle.id,
      label: vehicle.plateNumber,
    })),
  };
}

const CHECKLISTS_TUTORIAL = [
  {
    target: 'checklists-filters',
    title: 'Find the trips to follow up',
    body: 'Filter by vehicle, driver, status, reported issues, overdue trips, or start date.',
  },
];

/** `/checklists`: every trip checklist, with issue and overdue filters (US-29, US-30). */
export function ChecklistsList({
  csrfToken = '',
  canCreateJobOrder = false,
}: {
  csrfToken?: string;
  canCreateJobOrder?: boolean;
} = {}) {
  useTutorial({
    id: 'page:checklists',
    label: 'This page',
    steps: CHECKLISTS_TUTORIAL,
  });
  const params = checklistsQuery(useSearchParams());
  const router = useRouter();
  const query = params.toString();
  const hasFilters = FILTER_KEYS.some((key) => params.has(key));
  const checklists = useQuery({
    queryKey: checklistKeys.list(query),
    queryFn: ({ signal }) => listChecklists(query, signal),
    retry: false,
  });
  const options = useFilterOptions();
  const columns = useMemo(
    () =>
      checklistColumns({
        canSort: true,
        actions: { csrfToken, canCreateJobOrder },
      }),
    [canCreateJobOrder, csrfToken],
  );

  function replace(next: URLSearchParams): void {
    const search = checklistsQuery(next).toString();
    router.replace(search ? checklistsPath + '?' + search : checklistsPath, {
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

  const error =
    checklists.error instanceof ApiError ? checklists.error : undefined;
  if (error?.status === 403) return <ForbiddenState />;
  const page = checklists.data?.meta;
  const clearButton = hasFilters && (
    <Button variant="outline" onClick={clearFilters}>
      Clear filters
    </Button>
  );

  return (
    <section className="min-w-0 space-y-6">
      <RecordListHeading
        title="Checklists"
        total={page?.totalItems}
        description="Review trip inspections and follow up on reported issues."
      />
      <div
        role="group"
        aria-label="Checklist filters"
        data-tour="checklists-filters"
        className="flex flex-wrap items-end gap-2"
      >
        <DataTableFacetedFilter
          title="Vehicle"
          options={options.vehicles}
          value={params.get('vehicleId') ?? ''}
          onChange={(value) => change('vehicleId', value)}
        />
        <DataTableFacetedFilter
          title="Driver"
          options={options.drivers}
          value={params.get('driverId') ?? ''}
          onChange={(value) => change('driverId', value)}
        />
        <DataTableFacetedFilter
          title="Status"
          options={STATUS_OPTIONS}
          value={params.get('status') ?? ''}
          onChange={(value) => change('status', value)}
        />
        <DataTableFacetedFilter
          title="Issues"
          options={ISSUE_OPTIONS}
          value={params.get('hasIssues') ?? ''}
          onChange={(value) => change('hasIssues', value)}
        />
        <DataTableFacetedFilter
          title="Overdue"
          options={OVERDUE_OPTIONS}
          value={params.get('overdue') ?? ''}
          onChange={(value) => change('overdue', value)}
        />
        <div className="w-44">
          <DatePicker
            label="Started from"
            value={params.get('from')}
            max={params.get('to') ?? undefined}
            onChange={(value) => change('from', value ?? '')}
          />
        </div>
        <div className="w-44">
          <DatePicker
            label="Started to"
            value={params.get('to')}
            min={params.get('from') ?? undefined}
            onChange={(value) => change('to', value ?? '')}
          />
        </div>
        {clearButton}
      </div>
      {checklists.isLoadingError ? (
        <ErrorState
          retry={() => void checklists.refetch()}
          requestId={error?.requestId}
        />
      ) : checklists.data && !checklists.data.data.length ? (
        <EmptyState
          title={
            hasFilters
              ? 'No checklists match these filters'
              : 'No checklists yet'
          }
          action={clearButton}
        />
      ) : (
        <DataTable
          caption="Checklists"
          columns={columns}
          rows={checklists.data?.data ?? []}
          rowId={(row) => row.id}
          isLoading={checklists.isPending}
          sorting={[{ id: 'startedAt', desc: !params.has('sort') }]}
          onSortingChange={([started]) =>
            change('sort', started?.desc === false ? 'startedAt:asc' : '')
          }
        />
      )}
      {page && (
        <DataTablePagination
          label="Checklist pages"
          page={page}
          pageSizes={checklistsPageSizes}
          onPageChange={(target) => change('page', String(target))}
          onPageSizeChange={(size) => change('pageSize', String(size))}
        />
      )}
    </section>
  );
}
