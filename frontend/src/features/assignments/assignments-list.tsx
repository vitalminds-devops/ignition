'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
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
  assignmentKeys,
  assignmentsPageSizes,
  assignmentsPath,
  assignmentsQuery,
  listAssignments,
} from './api';
import { AssignDialog } from './assign-dialog';
import { assignmentColumns } from './assignment-columns';

const FILTER_KEYS = ['driverId', 'vehicleId', 'current', 'from', 'to'];
const CURRENT_OPTIONS = [{ value: 'true', label: 'Current only' }];
// shortcut: filter pickers list the first 100 drivers and vehicles; add server search past that.
const OPTION_QUERY = 'pageSize=100';

function useFilterOptions() {
  const drivers = useQuery({
    queryKey: driverKeys.list(OPTION_QUERY),
    queryFn: ({ signal }) => listDrivers(OPTION_QUERY, signal),
    retry: false,
    staleTime: 60_000,
  });
  const vehicles = useQuery({
    queryKey: vehicleKeys.list(OPTION_QUERY),
    queryFn: ({ signal }) => listVehicles(OPTION_QUERY, signal),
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

const ASSIGNMENTS_TUTORIAL = [
  {
    target: 'assignment-create',
    title: 'Assign a driver',
    body: 'Pick a driver and a company vehicle to start an assignment.',
  },
  {
    target: 'assignments-filters',
    title: 'Filter assignments',
    body: 'Narrow by driver, vehicle, current assignments only, or the date they started.',
  },
];

/** `/assignments`: every assignment, filterable by driver, vehicle, current, and date (AC-26.6). */
export function AssignmentsList({
  canChange,
  canDeactivateDriver,
  csrfToken,
}: {
  canChange: boolean;
  canDeactivateDriver: boolean;
  csrfToken: string;
}) {
  useTutorial({
    id: 'page:assignments',
    label: 'This page',
    steps: ASSIGNMENTS_TUTORIAL,
  });
  const params = assignmentsQuery(useSearchParams());
  const router = useRouter();
  const query = params.toString();
  const hasFilters = FILTER_KEYS.some((key) => params.has(key));
  const assignments = useQuery({
    queryKey: assignmentKeys.list(query),
    queryFn: ({ signal }) => listAssignments(query, signal),
    retry: false,
  });
  const options = useFilterOptions();
  const columns = useMemo(
    () =>
      assignmentColumns({
        csrfToken,
        canRelease: canChange,
        canAssign: canChange,
        canDeactivateDriver,
      }),
    [csrfToken, canChange, canDeactivateDriver],
  );

  function replace(next: URLSearchParams): void {
    const search = assignmentsQuery(next).toString();
    router.replace(search ? assignmentsPath + '?' + search : assignmentsPath, {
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
    assignments.error instanceof ApiError ? assignments.error : undefined;
  if (error?.status === 403) return <ForbiddenState />;
  const page = assignments.data?.meta;
  const clearButton = hasFilters && (
    <Button variant="outline" onClick={clearFilters}>
      Clear filters
    </Button>
  );

  return (
    <section className="min-w-0 space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Assignments</h1>
          <p className="text-muted-foreground">
            Who drove which vehicle, and when.
          </p>
        </div>
        {canChange && (
          <AssignDialog
            csrfToken={csrfToken}
            title="New assignment"
            trigger={
              <Button data-tour="assignment-create">
                <Plus aria-hidden />
                New assignment
              </Button>
            }
          />
        )}
      </header>
      <div
        role="group"
        aria-label="Assignment filters"
        data-tour="assignments-filters"
        className="flex flex-wrap items-end gap-2"
      >
        <DataTableFacetedFilter
          title="Driver"
          options={options.drivers}
          value={params.get('driverId') ?? ''}
          onChange={(value) => change('driverId', value)}
        />
        <DataTableFacetedFilter
          title="Vehicle"
          options={options.vehicles}
          value={params.get('vehicleId') ?? ''}
          onChange={(value) => change('vehicleId', value)}
        />
        <DataTableFacetedFilter
          title="Status"
          options={CURRENT_OPTIONS}
          value={params.get('current') ?? ''}
          onChange={(value) => change('current', value)}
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
      {assignments.isLoadingError ? (
        <ErrorState
          retry={() => void assignments.refetch()}
          requestId={error?.requestId}
        />
      ) : assignments.data && !assignments.data.data.length ? (
        <EmptyState
          title={
            hasFilters
              ? 'No assignments match these filters'
              : 'No assignments yet'
          }
          action={clearButton}
        />
      ) : (
        <DataTable
          caption="Assignments"
          columns={columns}
          rows={assignments.data?.data ?? []}
          rowId={(row) => row.id}
          isLoading={assignments.isPending}
        />
      )}
      {page && (
        <DataTablePagination
          label="Assignment pages"
          page={page}
          pageSizes={assignmentsPageSizes}
          onPageChange={(target) => change('page', String(target))}
          onPageSizeChange={(size) => change('pageSize', String(size))}
        />
      )}
    </section>
  );
}
