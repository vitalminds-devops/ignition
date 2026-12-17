'use client';

import { useSearchParams } from 'next/navigation';
import type { JSX } from 'react';
import { EmptyState, ErrorState } from '@/components/page-states';
import { Skeleton } from '@/components/ui/skeleton';
import type { QueuedEntry } from '@/features/outbox/outbox-store';
import { useOutboxEntries } from '@/features/outbox/use-outbox';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError } from '@/lib/api-client';
import { EndTripForm } from './end-trip-form';
import { useOpenTrip } from './offline-context';

const LOADING = <Skeleton className="h-96 w-full rounded-xl" />;

const END_TRIP_TUTORIAL = [
  {
    target: 'end-trip-reading',
    title: 'Enter the odometer out',
    body: 'Type the reading and take a photo of the odometer. The trip distance updates as you type.',
  },
  {
    target: 'end-trip-submit',
    title: 'End the trip',
    body: 'A long trip asks you to confirm first. With no signal, the end waits in the Outbox.',
  },
];

/**
 * `/m/trips/end`: one static page for every trip, so it opens offline.
 * `?id=` a trip on the server, `?start=` a start still in the outbox, or
 * `?entry=` a queued end trip to edit from Needs attention (AC-43.1).
 */
export function TripEndPage({ csrfToken }: { csrfToken: string }): JSX.Element {
  useTutorial({
    id: 'page:trip-end',
    label: 'This page',
    steps: END_TRIP_TUTORIAL,
  });
  const params = useSearchParams();
  const outbox = useOutboxEntries();
  const id = params.get('id');
  const start = params.get('start');
  const entryId = params.get('entry');
  if (outbox.isPending) return LOADING;
  const ends = outbox.entries.filter(({ kind }) => kind === 'END_TRIP');
  if (entryId)
    return (
      <EditQueuedEnd
        csrfToken={csrfToken}
        entry={ends.find(({ localId }) => localId === entryId)}
      />
    );
  if (start)
    return (
      <EndQueuedStart
        csrfToken={csrfToken}
        start={outbox.entries.find(
          ({ localId, kind }) => localId === start && kind === 'START_TRIP',
        )}
        isEnded={ends.some(({ startLocalId }) => startLocalId === start)}
      />
    );
  if (!id) return <EmptyState title="Trip not found" />;
  if (ends.some(({ checklistId }) => checklistId === id))
    return <EmptyState title="This trip's end is waiting to send" />;
  return <EndServerTrip csrfToken={csrfToken} id={id} />;
}

function EditQueuedEnd({
  csrfToken,
  entry,
}: {
  csrfToken: string;
  entry: QueuedEntry | undefined;
}): JSX.Element {
  if (!entry)
    return <EmptyState title="This entry is no longer in the Outbox" />;
  return (
    <EndTripForm
      csrfToken={csrfToken}
      trip={{
        id: entry.checklistId,
        odometerIn: entry.summary.odometerIn ?? '0',
      }}
      queue={{
        startLocalId: entry.startLocalId,
        vehicle: entry.summary.vehicle,
        editing: entry,
      }}
    />
  );
}

function EndQueuedStart({
  csrfToken,
  start,
  isEnded,
}: {
  csrfToken: string;
  start: QueuedEntry | undefined;
  isEnded: boolean;
}): JSX.Element {
  if (!start)
    return <EmptyState title="This trip was sent. End it from Home." />;
  if (isEnded) return <EmptyState title="This trip's end is waiting to send" />;
  return (
    <EndTripForm
      csrfToken={csrfToken}
      trip={{ id: null, odometerIn: start.summary.odometerIn ?? '0' }}
      queue={{ startLocalId: start.localId, vehicle: start.summary.vehicle }}
    />
  );
}

function EndServerTrip({
  csrfToken,
  id,
}: {
  csrfToken: string;
  id: string;
}): JSX.Element {
  const trip = useOpenTrip(id);
  if (trip.isPending) return LOADING;
  if (trip.isError)
    return trip.error instanceof ApiError && trip.error.status === 404 ? (
      <EmptyState title="Trip not found" />
    ) : (
      <ErrorState retry={() => void trip.refetch()} />
    );
  const isOpen =
    trip.data.status === 'OPEN' && trip.data.allowedActions.includes('update');
  if (!isOpen) return <EmptyState title="This trip has already ended" />;
  return (
    <EndTripForm
      csrfToken={csrfToken}
      trip={trip.data}
      queue={{ startLocalId: null, vehicle: trip.data.vehicle }}
    />
  );
}
