'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import type { JSX } from 'react';
import { RecordListHeading } from '@/components/record-list-heading';
import { DataTableFacetedFilter } from '@/components/data-table-faceted-filter';
import { DataTablePagination } from '@/components/data-table-pagination';
import { DatePicker } from '@/components/forms/date-picker';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
} from '@/components/page-states';
import { Button } from '@/components/ui/button';
import { driverName, listDrivers } from '@/features/drivers/api';
import { listVehicles } from '@/features/vehicles/api';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError } from '@/lib/api-client';
import type { ApiPage } from '@/lib/api-client';
import {
  carWashKeys,
  carWashesQuery,
  carWashesUrl,
  listCarWashes,
  loadWashOptions,
  washPageSizes,
} from './api';
import type { CarWash } from './api';
import { CarWashDialog } from './car-wash-dialog';
import { CarWashTable } from './car-wash-table';

const FILTERS = ['vehicleId', 'driverId', 'from', 'to'] as const;

function useFilterOptions() {
  const vehicles = useQuery({
    queryKey: ['vehicles', 'wash-options', 'history'],
    queryFn: ({ signal }) =>
      loadWashOptions((page) =>
        listVehicles(`ownership=COMPANY&pageSize=100&page=${page}`, signal),
      ),
    retry: false,
  });
  const drivers = useQuery({
    queryKey: ['drivers', 'wash-options', 'history'],
    queryFn: ({ signal }) =>
      loadWashOptions((page) =>
        listDrivers(`pageSize=100&page=${page}`, signal),
      ),
    retry: false,
  });
  return {
    vehicles: (vehicles.data ?? []).map((vehicle) => ({
      value: vehicle.id,
      label: vehicle.plateNumber,
    })),
    drivers: (drivers.data ?? []).map((driver) => ({
      value: driver.id,
      label: driverName(driver),
    })),
    failed: vehicles.isError || drivers.isError,
    retry: () => {
      if (vehicles.isError) void vehicles.refetch();
      if (drivers.isError) void drivers.refetch();
    },
  };
}

const CAR_WASHES_TUTORIAL = [
  {
    target: 'car-wash-create',
    title: 'Record a car wash',
    body: 'Add a wash for a driver and attach its photo.',
  },
  {
    target: 'car-washes-filters',
    title: 'Narrow the list',
    body: 'Filter by vehicle, driver, or wash date.',
  },
];

export function CarWashesList({
  initial,
  initialQuery,
  csrfToken,
  canCreate,
}: {
  initial: ApiPage<CarWash>;
  initialQuery: string;
  csrfToken: string;
  canCreate: boolean;
}): JSX.Element {
  useTutorial({
    id: 'page:car-washes',
    label: 'This page',
    steps: CAR_WASHES_TUTORIAL,
  });
  const router = useRouter();
  const params = carWashesQuery(useSearchParams());
  const query = params.toString();
  const washes = useQuery({
    queryKey: carWashKeys.list(query),
    queryFn: ({ signal }) => listCarWashes(query, signal),
    initialData: query === initialQuery ? initial : undefined,
    retry: false,
  });
  const options = useFilterOptions();
  const hasFilters = FILTERS.some((key) => params.has(key));
  const error = washes.error instanceof ApiError ? washes.error : undefined;
  if (error?.status === 403) return <ForbiddenState />;

  function replace(): void {
    router.replace(carWashesUrl(carWashesQuery(params).toString()), {
      scroll: false,
    });
  }

  function change(key: string, value: string): void {
    if (key !== 'page') params.delete('page');
    if (value) params.set(key, value);
    else params.delete(key);
    replace();
  }

  return (
    <section className="min-w-0 space-y-6">
      <RecordListHeading
        title="Car washes"
        total={washes.data?.meta.totalItems}
        description="Review vehicle wash records, photos, and notes."
      >
        {canCreate && <CarWashDialog csrfToken={csrfToken} />}
      </RecordListHeading>
      <div
        role="group"
        aria-label="Car wash filters"
        data-tour="car-washes-filters"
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
        <div className="w-44">
          <DatePicker
            label="Washed from"
            value={params.get('from')}
            max={params.get('to') ?? undefined}
            onChange={(value) => change('from', value ?? '')}
          />
        </div>
        <div className="w-44">
          <DatePicker
            label="Washed to"
            value={params.get('to')}
            min={params.get('from') ?? undefined}
            onChange={(value) => change('to', value ?? '')}
          />
        </div>
        {hasFilters && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              for (const key of [...FILTERS, 'page']) params.delete(key);
              replace();
            }}
          >
            Clear filters
          </Button>
        )}
      </div>
      {options.failed && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
          Could not load all filter choices.
          <Button type="button" variant="outline" onClick={options.retry}>
            Try again
          </Button>
        </div>
      )}
      {washes.isLoadingError ? (
        <ErrorState
          retry={() => void washes.refetch()}
          requestId={error?.requestId}
        />
      ) : washes.data && washes.data.data.length === 0 ? (
        <EmptyState
          title={
            hasFilters
              ? 'No car washes match these filters'
              : 'No car washes yet'
          }
        />
      ) : (
        <CarWashTable
          rows={washes.data?.data ?? []}
          loading={washes.isPending}
          sorting={[{ id: 'washDate', desc: !params.has('sort') }]}
          onSortingChange={([date]) =>
            change('sort', date?.desc === false ? 'washDate:asc' : '')
          }
        />
      )}
      {washes.data && (
        <DataTablePagination
          label="Car wash pages"
          page={washes.data.meta}
          pageSizes={washPageSizes}
          onPageChange={(page) => change('page', String(page))}
          onPageSizeChange={(size) => change('pageSize', String(size))}
        />
      )}
    </section>
  );
}
