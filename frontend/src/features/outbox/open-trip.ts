import { endTripUrl } from '@/features/trips/api';
import type { NewTripContext, VehicleRef } from '@/features/trips/api';
import type { QueuedEntry } from './outbox-store';

export type OpenTrip =
  | {
      source: 'server';
      id: string;
      vehicle: VehicleRef;
      startedAt: string;
    }
  | {
      source: 'outbox';
      localId: string;
      vehicle: VehicleRef;
      startedAt: string;
      odometerIn: string;
    };

/**
 * The driver's open trip, counting the outbox (one open per driver, AC-27.3):
 * a queued start without a queued end, else the server's open trip unless an
 * end for it is queued.
 */
export function findOpenTrip(
  serverOpen: NewTripContext['openChecklist'] | undefined,
  entries: QueuedEntry[],
): OpenTrip | null {
  const ends = entries.filter(({ kind }) => kind === 'END_TRIP');
  const queuedStart = entries.findLast(
    (entry) =>
      entry.kind === 'START_TRIP' &&
      !ends.some(({ startLocalId }) => startLocalId === entry.localId),
  );
  if (queuedStart)
    return {
      source: 'outbox',
      localId: queuedStart.localId,
      vehicle: queuedStart.summary.vehicle,
      startedAt: queuedStart.capturedAt,
      odometerIn: queuedStart.summary.odometerIn ?? '0',
    };
  if (
    !serverOpen ||
    ends.some(({ checklistId }) => checklistId === serverOpen.id)
  )
    return null;
  return { source: 'server', ...serverOpen };
}

/** Where End trip goes for this open trip. */
export function endTripHref(open: OpenTrip): string {
  return open.source === 'server'
    ? endTripUrl({ id: open.id })
    : endTripUrl({ start: open.localId });
}
