'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { JSX, ReactNode } from 'react';
import { EmptyState, ErrorState, TitledState } from '@/components/page-states';
import { PlateChip } from '@/components/plate-chip';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tutorial, useTutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError } from '@/lib/api-client';
import { formatManilaDateTime, formatOdometer } from '@/lib/formatters';
import { endTripUrl, getTrip, tripKeys, tripUrl } from './api';
import type { Trip } from './api';
import { InspectionGrid } from './inspection-grid';
import { EDIT_TRIP_TUTORIAL, TripForm } from './trip-form';
import { TripStatus } from './trip-list';

function useTrip(id: string) {
  return useQuery({
    queryKey: tripKeys.detail(id),
    queryFn: ({ signal }) => getTrip(id, signal),
    retry: (count, error) =>
      !(error instanceof ApiError && error.status === 404) && count < 2,
  });
}

/** Loading, missing, and error states shared by the trip pages. */
function TripLoader({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: (trip: Trip) => ReactNode;
}) {
  const trip = useTrip(id);
  if (trip.isPending)
    return (
      <TitledState title={title}>
        <Skeleton className="h-96 w-full rounded-xl" />
      </TitledState>
    );
  if (trip.isLoadingError)
    return (
      <TitledState title={title}>
        {trip.error instanceof ApiError && trip.error.status === 404 ? (
          <EmptyState title="Trip not found" />
        ) : (
          <ErrorState retry={() => void trip.refetch()} />
        )}
      </TitledState>
    );
  return children(trip.data);
}

const TRIP_DETAIL_TUTORIAL = [
  {
    target: 'trip-status',
    title: 'Check the trip status',
    body: 'Open until you end it, Overdue after a day, then Completed. Needs repair means the inspection found a problem.',
  },
  {
    target: 'trip-end',
    title: 'End the trip',
    body: 'When you’re back, tap End trip to record the odometer out.',
  },
  {
    target: 'trip-edit',
    title: 'Fix a mistake',
    body: 'While the trip is Open, tap Edit to correct the route, odometer in, or inspection.',
  },
  {
    target: 'trip-summary',
    title: 'Review the trip',
    body: 'The route, odometer readings, distance, tools, and remarks.',
  },
  {
    target: 'trip-inspection',
    title: 'Review the inspection',
    body: 'What you checked before driving and the result for each item.',
  },
];

function canChange(trip: Trip): boolean {
  return trip.status === 'OPEN' && trip.allowedActions.includes('update');
}

/** `/m/trips/{id}`: a read-only summary; an Open trip offers End trip and Edit. */
export function TripDetail({ id }: { id: string }): JSX.Element {
  return (
    <TripLoader id={id} title="Trip">
      {(trip) => (
        <div className="space-y-6">
          <Tutorial
            id="page:trip-detail"
            label="This page"
            steps={TRIP_DETAIL_TUTORIAL}
          />
          <div className="space-y-3">
            <h1 className="text-2xl font-semibold tracking-tight">Trip</h1>
            <PlateChip size="lg">{trip.vehicle.plateNumber}</PlateChip>
            <div className="w-fit" data-tour="trip-status">
              <TripStatus trip={trip} />
            </div>
          </div>
          {canChange(trip) && (
            <div className="grid gap-3">
              <Button
                asChild
                size="lg"
                className="h-14 text-base"
                data-tour="trip-end"
              >
                <Link href={endTripUrl({ id: trip.id })}>End trip</Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="lg"
                className="h-12"
                data-tour="trip-edit"
              >
                <Link href={tripUrl(trip.id) + '/edit'}>Edit</Link>
              </Button>
            </div>
          )}
          <TripSummaryCard trip={trip} />
          <InspectionCard trip={trip} />
        </div>
      )}
    </TripLoader>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

function TripSummaryCard({ trip }: { trip: Trip }) {
  return (
    <Card data-tour="trip-summary">
      <CardContent>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3">
          <Row label="Started">{formatManilaDateTime(trip.startedAt)}</Row>
          <Row label="Route">
            {trip.origin.name} to {trip.destination.name}
          </Row>
          <Row label="Odometer in">
            <span className="font-mono">{formatOdometer(trip.odometerIn)}</span>
          </Row>
          <Row label="Odometer out">
            <span className="font-mono">
              {trip.odometerOut ? formatOdometer(trip.odometerOut) : '—'}
            </span>
          </Row>
          <Row label="Distance">
            <span className="font-mono">
              {trip.distance ? formatOdometer(trip.distance) : '—'}
            </span>
          </Row>
          {trip.completedAt && (
            <Row label="Ended">{formatManilaDateTime(trip.completedAt)}</Row>
          )}
          <Row label="Tools">
            {trip.tools.length
              ? trip.tools
                  .map((tool) => `${tool.name} × ${tool.quantity}`)
                  .join(', ')
              : 'None'}
          </Row>
          <Row label="Remarks">
            <span className="whitespace-pre-wrap">{trip.remarks}</span>
          </Row>
          {trip.comments && (
            <Row label="Comments">
              <span className="whitespace-pre-wrap">{trip.comments}</span>
            </Row>
          )}
        </dl>
      </CardContent>
    </Card>
  );
}

function InspectionCard({ trip }: { trip: Trip }) {
  return (
    <Card data-tour="trip-inspection">
      <CardContent className="space-y-3">
        <h2 className="text-lg font-semibold">Inspection</h2>
        <InspectionGrid inspection={trip.inspection} />
      </CardContent>
    </Card>
  );
}

/** `/m/trips/{id}/edit`: corrections while the trip is Open (AC-30.3). */
export function TripEdit({
  id,
  csrfToken,
}: {
  id: string;
  csrfToken: string;
}): JSX.Element {
  useTutorial({
    id: 'page:trip-edit',
    label: 'This page',
    steps: EDIT_TRIP_TUTORIAL,
  });
  return (
    <TripLoader id={id} title="Edit trip">
      {(trip) =>
        canChange(trip) ? (
          <TripForm csrfToken={csrfToken} trip={trip} />
        ) : (
          <TitledState title="Edit trip">
            <EmptyState title="This trip can no longer be edited" />
          </TitledState>
        )
      }
    </TripLoader>
  );
}
