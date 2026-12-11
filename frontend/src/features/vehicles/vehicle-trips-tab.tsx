'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useMemo } from 'react';
import { DataTable } from '@/components/data-table';
import { EmptyState, ErrorState } from '@/components/page-states';
import { Button } from '@/components/ui/button';
import {
  checklistKeys,
  checklistsPath,
  listChecklists,
} from '@/features/checklists/api';
import { checklistColumns } from '@/features/checklists/checklist-columns';

const RECENT = 20;

/** The vehicle profile's Trips tab: its recent checklists with issue and overdue badges (AC-29.1). */
export function VehicleTripsTab({ vehicleId }: { vehicleId: string }) {
  const query = `vehicleId=${vehicleId}&pageSize=${RECENT}`;
  const checklists = useQuery({
    queryKey: checklistKeys.list(query),
    queryFn: ({ signal }) => listChecklists(query, signal),
    retry: false,
  });
  const columns = useMemo(() => checklistColumns({ withVehicle: false }), []);
  if (checklists.isError)
    return <ErrorState retry={() => void checklists.refetch()} />;
  if (checklists.data && !checklists.data.data.length)
    return <EmptyState title="No trips yet" />;
  const total = checklists.data?.meta.totalItems ?? 0;
  return (
    <div className="grid gap-3">
      <DataTable
        caption="Trips"
        columns={columns}
        rows={checklists.data?.data ?? []}
        rowId={(row) => row.id}
        isLoading={checklists.isPending}
      />
      {total > RECENT && (
        <Button asChild variant="outline" className="justify-self-start">
          <Link href={`${checklistsPath}?vehicleId=${vehicleId}`}>
            All {total} trips
          </Link>
        </Button>
      )}
    </div>
  );
}
