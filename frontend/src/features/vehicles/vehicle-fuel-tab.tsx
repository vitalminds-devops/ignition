'use client';

import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { DataTable } from '@/components/data-table';
import { DataTablePagination } from '@/components/data-table-pagination';
import { EmptyState, ErrorState } from '@/components/page-states';
import { fuelKeys, fuelPageSizes, listFuelEntries } from '@/features/fuel/api';
import type { FuelTotals } from '@/features/fuel/api';
import { fuelColumns, TotalsStrip } from '@/features/fuel/fuel-list';
import { ApiError } from '@/lib/api-client';

/** A vehicle's fuel entries for the profile's range, with totals (UI flows, Fuel tab). */
export function VehicleFuelTab({
  vehicleId,
  range,
  csrfToken,
  canUpdate,
}: {
  vehicleId: string;
  range: string;
  csrfToken: string;
  canUpdate: boolean;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const query = new URLSearchParams(range);
  query.set('vehicleId', vehicleId);
  query.set('page', String(page));
  query.set('pageSize', String(pageSize));
  const key = query.toString();
  const entries = useQuery({
    queryKey: fuelKeys.list(key),
    queryFn: ({ signal }) => listFuelEntries(key, signal),
    retry: false,
  });
  const columns = useMemo(
    () => fuelColumns({ csrfToken, canUpdate, withConsumer: false }),
    [csrfToken, canUpdate],
  );
  if (entries.isError)
    return (
      <ErrorState
        retry={() => void entries.refetch()}
        requestId={
          entries.error instanceof ApiError
            ? entries.error.requestId
            : undefined
        }
      />
    );
  const meta = entries.data?.meta as
    | (NonNullable<typeof entries.data>['meta'] & { totals?: FuelTotals })
    | undefined;
  if (entries.data && !entries.data.data.length)
    return (
      <EmptyState title="No fuel entries for this vehicle in this range" />
    );
  return (
    <div className="grid gap-4">
      <TotalsStrip totals={meta?.totals} />
      <DataTable
        caption="Fuel entries for this vehicle"
        columns={columns}
        rows={entries.data?.data ?? []}
        rowId={(row) => row.id}
        isLoading={entries.isPending}
      />
      {meta && (
        <DataTablePagination
          label="Fuel entry pages"
          page={meta}
          pageSizes={fuelPageSizes}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      )}
    </div>
  );
}
