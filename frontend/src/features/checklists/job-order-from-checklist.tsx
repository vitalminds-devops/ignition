'use client';

import { useQuery } from '@tanstack/react-query';
import type { JSX } from 'react';
import { EmptyState, ErrorState } from '@/components/page-states';
import { Skeleton } from '@/components/ui/skeleton';
import { JobOrderForm } from '@/features/job-orders/job-order-form';
import { getTrip, tripKeys } from '@/features/trips/api';
import { ApiError } from '@/lib/api-client';
import { checklistPrefill } from './complaint';

/** `/job-orders/new?fromChecklist={id}`: the job order form prefilled from a flagged checklist (AC-29.2). */
export function JobOrderFromChecklist({
  checklistId,
  csrfToken,
}: {
  checklistId: string;
  csrfToken: string;
}): JSX.Element {
  const checklist = useQuery({
    queryKey: tripKeys.detail(checklistId),
    queryFn: ({ signal }) => getTrip(checklistId, signal),
    retry: false,
  });
  if (checklist.isPending)
    return <Skeleton className="h-96 w-full rounded-xl" />;
  if (checklist.isLoadingError)
    return checklist.error instanceof ApiError &&
      checklist.error.status === 404 ? (
      <EmptyState title="Trip checklist not found" />
    ) : (
      <ErrorState retry={() => void checklist.refetch()} />
    );
  return (
    <JobOrderForm
      prefill={checklistPrefill(checklist.data)}
      csrfToken={csrfToken}
    />
  );
}
