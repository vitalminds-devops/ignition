'use client';

import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { DataTable } from '@/components/data-table';
import { DataTablePagination } from '@/components/data-table-pagination';
import { EmptyState, ErrorState } from '@/components/page-states';
import { ApiError } from '@/lib/api-client';
import { assignmentKeys, assignmentsPageSizes, listAssignments } from './api';
import { assignmentColumns } from './assignment-columns';

/** One driver's or one vehicle's assignments, newest first (AC-26.6). */
export function AssignmentHistory({
  filter,
  csrfToken,
  canRelease,
  canAssign,
  canDeactivateDriver,
}: {
  filter: { driverId: string } | { vehicleId: string };
  csrfToken: string;
  canRelease: boolean;
  canAssign: boolean;
  canDeactivateDriver: boolean;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const isDriver = 'driverId' in filter;
  const query = new URLSearchParams({
    ...filter,
    page: String(page),
    pageSize: String(pageSize),
  }).toString();
  const assignments = useQuery({
    queryKey: assignmentKeys.list(query),
    queryFn: ({ signal }) => listAssignments(query, signal),
    retry: false,
  });
  const columns = useMemo(
    () =>
      assignmentColumns({
        csrfToken,
        canRelease,
        canAssign,
        canDeactivateDriver,
        omit: isDriver ? 'driver' : 'vehicle',
      }),
    [csrfToken, canAssign, canDeactivateDriver, canRelease, isDriver],
  );
  if (assignments.isLoadingError)
    return (
      <ErrorState
        retry={() => void assignments.refetch()}
        requestId={
          assignments.error instanceof ApiError
            ? assignments.error.requestId
            : undefined
        }
      />
    );
  if (assignments.data && !assignments.data.data.length)
    return (
      <EmptyState
        title={
          isDriver ? 'No vehicles assigned yet' : 'No drivers assigned yet'
        }
      />
    );
  return (
    <div className="grid gap-4">
      <DataTable
        caption={isDriver ? 'Vehicle assignments' : 'Driver assignments'}
        columns={columns}
        rows={assignments.data?.data ?? []}
        rowId={(row) => row.id}
        isLoading={assignments.isPending}
      />
      {assignments.data && (
        <DataTablePagination
          label="Assignment pages"
          page={assignments.data.meta}
          pageSizes={assignmentsPageSizes}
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
