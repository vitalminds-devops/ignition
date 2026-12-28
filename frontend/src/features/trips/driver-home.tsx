'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { JSX } from 'react';
import { EmptyState, ErrorState } from '@/components/page-states';
import { PlateChip } from '@/components/plate-chip';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { ComplianceState } from '@/features/compliance/api';
import { ComplianceStateBadge } from '@/features/compliance/compliance-badge';
import { endTripHref, findOpenTrip } from '@/features/outbox/open-trip';
import type { OpenTrip } from '@/features/outbox/open-trip';
import { countByStatus, useOutboxEntries } from '@/features/outbox/use-outbox';
import { useWashVehicles } from '@/features/car-washes/use-wash-vehicles';
import { IosInstallSteps } from '@/features/pwa/ios-install-steps';
import { Tutorial } from '@/features/tutorials/tutorial-provider';
import { getVehicle, vehicleKeys } from '@/features/vehicles/api';
import { listTrips, RECENT_TRIPS, tripKeys } from './api';
import type { VehicleChoice } from './api';
import { useOpenTrip, useSiteAreas, useTripContext } from './offline-context';
import { TripCards } from './trip-list';

const OVERDUE_AFTER_MS = 24 * 60 * 60 * 1000;

// Start trip and End trip never show together, so the tutorial keeps the one on screen.
const HOME_TUTORIAL = [
  {
    target: 'home-outbox',
    title: 'Check entries on this phone',
    body: 'Trips and car washes saved without signal wait here. Tap a count to open the Outbox.',
  },
  {
    target: 'home-vehicle',
    title: 'See your assigned vehicle',
    body: 'Your vehicle and whether its registration and insurance are current.',
  },
  {
    target: 'home-start-trip',
    title: 'Start a trip',
    body: 'Before you drive, tap Start trip to inspect the vehicle and record the odometer.',
  },
  {
    target: 'home-end-trip',
    title: 'End your trip',
    body: 'When you’re back, tap End trip to record the odometer out. One trip stays open until you end it.',
  },
  {
    target: 'home-recent-trips',
    title: 'Look back at your trips',
    body: 'Tap a trip to see its details and inspection.',
  },
  {
    target: 'driver-navigation',
    title: 'Move between pages',
    body: 'Open Home, your trips, car washes, and your vehicle from here.',
  },
];

/** `/m`: the assigned vehicle, one big trip button, and recent trips (US-27, US-28). */
export function DriverHome({ now = new Date() }: { now?: Date }): JSX.Element {
  const context = useTripContext();
  const outbox = useOutboxEntries();
  const recent = useQuery({
    queryKey: tripKeys.list(RECENT_TRIPS),
    queryFn: ({ signal }) => listTrips(RECENT_TRIPS, signal),
  });
  const open = findOpenTrip(context.data?.openChecklist, outbox.entries);
  // Saves what the offline forms need while there's signal (AC-42.6): the open
  // trip's odometer in, the site areas, and the car wash vehicles.
  useOpenTrip(open?.source === 'server' ? open.id : null);
  useSiteAreas();
  useWashVehicles();
  if (context.isPending || outbox.isPending)
    return (
      <div className="space-y-4">
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-12 w-full rounded-full" />
      </div>
    );
  if (context.isError)
    return <ErrorState isWholePage retry={() => void context.refetch()} />;
  return (
    <div className="space-y-8">
      {/* Registered once loaded, recent trips included: steps whose targets are missing at start are dropped. */}
      {!recent.isPending && (
        <Tutorial id="page:home" label="This page" steps={HOME_TUTORIAL} />
      )}
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight">Home</h1>
        <IosInstallSteps />
        <OutboxCounts {...countByStatus(outbox.entries)} />
        <AssignedVehicle vehicle={context.data.assignedVehicle} />
        <TripButton open={open} now={now} />
      </div>
      <section className="space-y-3" aria-labelledby="recent-trips">
        <h2 id="recent-trips" className="text-lg font-semibold">
          Recent trips
        </h2>
        {recent.isPending ? (
          <Skeleton className="h-28 w-full rounded-xl" />
        ) : recent.isError ? (
          <ErrorState retry={() => void recent.refetch()} />
        ) : recent.data.data.length ? (
          <TripCards trips={recent.data.data} tourTarget="home-recent-trips" />
        ) : (
          <div data-tour="home-recent-trips">
            <EmptyState title="No trips yet" />
          </div>
        )}
      </section>
    </div>
  );
}

/** AC-43.4: entries on this phone, each count opening the Outbox. */
function OutboxCounts({
  waiting,
  needsAttention,
}: {
  waiting: number;
  needsAttention: number;
}) {
  if (!waiting && !needsAttention) return null;
  return (
    <Card data-tour="home-outbox">
      <CardContent className="space-y-2">
        <p className="text-sm text-muted-foreground">Outbox on this phone</p>
        <div className="grid grid-cols-2 gap-3">
          <Button asChild variant="outline" className="h-12">
            <Link href="/m/outbox">{waiting} waiting to send</Link>
          </Button>
          <Button
            asChild
            variant={needsAttention ? 'destructive' : 'outline'}
            className="h-12"
          >
            <Link href="/m/outbox">{needsAttention} need attention</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function TripButton({ open, now }: { open: OpenTrip | null; now: Date }) {
  if (!open)
    return (
      <Button
        asChild
        size="lg"
        className="h-14 w-full text-base"
        data-tour="home-start-trip"
      >
        <Link href="/m/trips/new">Start trip</Link>
      </Button>
    );
  const isOverdue =
    now.getTime() - new Date(open.startedAt).getTime() > OVERDUE_AFTER_MS;
  return (
    <div className="space-y-2">
      {isOverdue && (
        <StatusBadge tone="danger" size="lg">
          Overdue
        </StatusBadge>
      )}
      <Button
        asChild
        size="lg"
        className="h-14 w-full text-base"
        data-tour="home-end-trip"
      >
        <Link href={endTripHref(open)}>
          End trip · {open.vehicle.plateNumber}
        </Link>
      </Button>
    </div>
  );
}

function AssignedVehicle({ vehicle }: { vehicle: VehicleChoice | null }) {
  const details = useQuery({
    queryKey: vehicleKeys.detail(vehicle?.id ?? ''),
    queryFn: ({ signal }) => getVehicle(vehicle?.id ?? '', signal),
    enabled: !!vehicle,
  });
  if (!vehicle)
    return (
      <Card data-tour="home-vehicle">
        <CardContent>
          <p>
            No vehicle assigned. You can still start a trip with an available
            vehicle.
          </p>
        </CardContent>
      </Card>
    );
  const compliance = details.data?.compliance;
  const paper = (state?: ComplianceState) => {
    if (state) return <ComplianceStateBadge state={state} />;
    return details.isLoading ? <Skeleton className="h-5 w-32" /> : '—';
  };
  return (
    <Card data-tour="home-vehicle">
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">Your assigned vehicle</p>
        <PlateChip size="lg">{vehicle.plateNumber}</PlateChip>
        <p>
          {vehicle.brand} {vehicle.model}
        </p>
        {/* Rows as tall as a badge, on one line at 320 px, so the trip button below never moves under a tap (#423). */}
        <dl className="grid auto-rows-[minmax(--spacing(6.5),auto)] grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 max-[359px]:text-sm">
          <dt className="text-muted-foreground">Registration</dt>
          <dd className="flex">{paper(compliance?.registration)}</dd>
          <dt className="text-muted-foreground">Insurance</dt>
          <dd className="flex">{paper(compliance?.insurance)}</dd>
        </dl>
      </CardContent>
    </Card>
  );
}
