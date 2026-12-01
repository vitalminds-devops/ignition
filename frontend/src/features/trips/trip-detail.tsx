'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { JSX, ReactNode } from 'react';
import { EmptyState, ErrorState } from '@/components/page-states';
import { PlateChip } from '@/components/plate-chip';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api-client';
import { formatManilaDateTime, formatOdometer } from '@/lib/formatters';
import {
  getTrip,
  inspectionItems,
  resultLabels,
  tripKeys,
  tripUrl,
} from './api';
import type { Trip } from './api';
import { EndTripForm } from './end-trip-form';
import { TripForm } from './trip-form';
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
  children,
}: {
  id: string;
  children: (trip: Trip) => ReactNode;
}) {
  const trip = useTrip(id);
  if (trip.isPending) return <Skeleton className="h-96 w-full rounded-xl" />;
  if (trip.isError)
    return trip.error instanceof ApiError && trip.error.status === 404 ? (
      <EmptyState title="Trip not found" />
    ) : (
      <ErrorState retry={() => void trip.refetch()} />
    );
  return children(trip.data);
}

function canChange(trip: Trip): boolean {
  return trip.status === 'OPEN' && trip.allowedActions.includes('update');
}

/** `/m/trips/{id}`: a read-only summary; an Open trip offers End trip and Edit. */
export function TripDetail({ id }: { id: string }): JSX.Element {
  return (
    <TripLoader id={id}>
      {(trip) => (
        <div className="space-y-6">
          <div className="space-y-3">
            <h1 className="text-2xl font-semibold tracking-tight">Trip</h1>
            <PlateChip size="lg">{trip.vehicle.plateNumber}</PlateChip>
            <TripStatus trip={trip} />
          </div>
          {canChange(trip) && (
            <div className="grid gap-3">
              <Button asChild size="lg" className="h-14 text-base">
                <Link href={tripUrl(trip.id) + '/end'}>End trip</Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="h-12">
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
    <Card>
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
    <Card>
      <CardContent className="space-y-3">
        <h2 className="text-lg font-semibold">Inspection</h2>
        <ul className="divide-y">
          {inspectionItems.map(({ key, label }) => {
            const result = trip.inspection[key];
            return (
              <li
                key={key}
                className="flex min-h-11 items-center justify-between gap-3"
              >
                <span>{label}</span>
                {result === 'GOOD' ? (
                  <span className="text-muted-foreground">Good</span>
                ) : (
                  <StatusBadge
                    tone={result === 'BAD' ? 'danger' : 'warning'}
                    size="lg"
                  >
                    {resultLabels[result]}
                  </StatusBadge>
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

/** `/m/trips/{id}/end`. */
export function TripEnd({
  id,
  csrfToken,
}: {
  id: string;
  csrfToken: string;
}): JSX.Element {
  return (
    <TripLoader id={id}>
      {(trip) =>
        canChange(trip) ? (
          <EndTripForm csrfToken={csrfToken} trip={trip} />
        ) : (
          <EmptyState title="This trip has already ended" />
        )
      }
    </TripLoader>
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
  return (
    <TripLoader id={id}>
      {(trip) =>
        canChange(trip) ? (
          <TripForm csrfToken={csrfToken} trip={trip} />
        ) : (
          <EmptyState title="This trip can no longer be edited" />
        )
      }
    </TripLoader>
  );
}
