'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { JSX } from 'react';
import { EmptyState, ErrorState } from '@/components/page-states';
import { PlateChip } from '@/components/plate-chip';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tutorial } from '@/features/tutorials/tutorial-provider';
import { formatManilaDateTime, formatOdometer } from '@/lib/formatters';
import { listTrips, tripKeys, TRIPS_PAGE_SIZE, tripUrl } from './api';
import type { TripSummary } from './api';

const MAX_PAGE_SIZE = 100;

const TRIPS_TUTORIAL = [
  {
    target: 'trips-list',
    title: 'Find a trip',
    body: 'Your trips, newest first. Tap one to see its route, odometer, and inspection.',
  },
  {
    target: 'trips-load-more',
    title: 'See older trips',
    body: 'Tap Load more to add the next trips to the list.',
  },
];

/** Open, Overdue, or Completed, with a flag for inspection issues (AC-29.1). */
export function TripStatus({
  trip,
}: {
  trip: Pick<TripSummary, 'status' | 'isOverdue' | 'hasIssues'>;
}) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {trip.status === 'OPEN' ? (
        <StatusBadge tone={trip.isOverdue ? 'danger' : 'progress'} size="lg">
          {trip.isOverdue ? 'Overdue' : 'Open'}
        </StatusBadge>
      ) : (
        <StatusBadge tone="done" size="lg">
          Completed
        </StatusBadge>
      )}
      {trip.hasIssues && (
        <StatusBadge tone="warning" size="lg">
          Needs repair
        </StatusBadge>
      )}
    </span>
  );
}

/** `tourTarget` marks the first card: a whole list can be taller than the screen, leaving no room for the tip. */
export function TripCards({
  trips,
  tourTarget,
}: {
  trips: TripSummary[];
  tourTarget?: string;
}): JSX.Element {
  return (
    <ul className="space-y-3">
      {trips.map((trip, index) => (
        <li key={trip.id} data-tour={index === 0 ? tourTarget : undefined}>
          <Link
            href={tripUrl(trip.id)}
            className="flex min-h-16 items-center gap-3 rounded-xl border bg-card p-4 transition-colors duration-150 hover:bg-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            <span className="min-w-0 flex-1 space-y-2">
              <span className="flex flex-wrap items-center gap-2">
                <PlateChip>{trip.vehicle.plateNumber}</PlateChip>
                <span className="text-sm text-muted-foreground">
                  {formatManilaDateTime(trip.startedAt)}
                </span>
              </span>
              <span className="block truncate">
                {trip.origin.name} to {trip.destination.name}
              </span>
              <span className="flex flex-wrap items-center gap-2">
                <TripStatus trip={trip} />
                {trip.distance && (
                  <span className="font-mono text-sm">
                    {formatOdometer(trip.distance)}
                  </span>
                )}
              </span>
            </span>
            <ChevronRight
              aria-hidden
              className="size-5 text-muted-foreground"
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** `/m/trips`: the driver's own trips, newest first (AC-30.2). */
export function TripList(): JSX.Element {
  const [pageSize, setPageSize] = useState(TRIPS_PAGE_SIZE);
  const trips = useQuery({
    queryKey: tripKeys.list(pageSize),
    queryFn: ({ signal }) => listTrips(pageSize, signal),
    placeholderData: (previous) => previous,
  });
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">My trips</h1>
      {trips.isPending ? (
        <div className="space-y-3">
          {[0, 1, 2].map((row) => (
            <Skeleton key={row} className="h-28 w-full rounded-xl" />
          ))}
        </div>
      ) : trips.isError ? (
        <ErrorState retry={() => void trips.refetch()} />
      ) : (
        <>
          <Tutorial id="page:trips" label="This page" steps={TRIPS_TUTORIAL} />
          {trips.data.data.length === 0 ? (
            <div data-tour="trips-list">
              <EmptyState
                title="No trips yet"
                description="Start a trip from Home before you drive."
              />
            </div>
          ) : (
            <TripCards trips={trips.data.data} tourTarget="trips-list" />
          )}
          {/* shortcut: Load more grows one page up to the API maximum of 100 trips; add paging past that if drivers need older trips here. */}
          {trips.data.meta.totalItems > trips.data.data.length &&
            pageSize < MAX_PAGE_SIZE && (
              <Button
                variant="outline"
                size="lg"
                className="h-12 w-full"
                data-tour="trips-load-more"
                isPending={trips.isFetching}
                onClick={() =>
                  setPageSize(
                    Math.min(pageSize + TRIPS_PAGE_SIZE, MAX_PAGE_SIZE),
                  )
                }
              >
                Load more
              </Button>
            )}
        </>
      )}
    </div>
  );
}
