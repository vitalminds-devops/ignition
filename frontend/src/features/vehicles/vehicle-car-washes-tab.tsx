'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { JSX } from 'react';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
} from '@/components/page-states';
import { Button } from '@/components/ui/button';
import {
  carWashKeys,
  carWashesUrl,
  listCarWashes,
} from '@/features/car-washes/api';
import { CarWashTable } from '@/features/car-washes/car-wash-table';
import { ApiError } from '@/lib/api-client';

const RECENT_WASHES = 20;

export function VehicleCarWashesTab({
  vehicleId,
}: {
  vehicleId: string;
}): JSX.Element {
  const query = new URLSearchParams({ vehicleId }).toString();
  const washes = useQuery({
    queryKey: carWashKeys.list(query),
    queryFn: ({ signal }) => listCarWashes(query, signal),
    retry: false,
  });
  if (washes.error instanceof ApiError && washes.error.status === 403)
    return <ForbiddenState />;
  if (washes.isError) return <ErrorState retry={() => void washes.refetch()} />;
  if (washes.data && !washes.data.data.length)
    return <EmptyState title="No car washes yet for this vehicle" />;
  const total = washes.data?.meta.totalItems ?? 0;
  return (
    <div className="grid min-w-0 gap-3">
      <CarWashTable
        rows={washes.data?.data ?? []}
        loading={washes.isPending}
        withVehicle={false}
      />
      {total > RECENT_WASHES && (
        <Button asChild variant="outline" className="justify-self-start">
          <Link href={carWashesUrl(query)}>All {total} car washes</Link>
        </Button>
      )}
    </div>
  );
}
