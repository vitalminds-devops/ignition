'use client';

import { useQuery } from '@tanstack/react-query';
import { ClipboardPlus, Pencil, Route } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { JSX, ReactNode } from 'react';
import { DetailCard, DetailRow, DetailSection } from '@/components/detail-list';
import { EmptyState, ErrorState } from '@/components/page-states';
import { PlateChip } from '@/components/plate-chip';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { fileUrl } from '@/features/compliance/api';
import { getTrip, tripKeys } from '@/features/trips/api';
import type { OdometerPhoto, Trip } from '@/features/trips/api';
import { EndTripForm } from '@/features/trips/end-trip-form';
import { InspectionGrid } from '@/features/trips/inspection-grid';
import { TripForm } from '@/features/trips/trip-form';
import { ApiError } from '@/lib/api-client';
import { formatManilaDateTime, formatOdometer } from '@/lib/formatters';
import { checklistsPath } from './api';
import { ChecklistBadges } from './checklist-columns';

/** `/checklists/{id}`: trip facts, inspection, photos, and the office actions (US-29, US-30). */
export function ChecklistDetail({
  id,
  csrfToken,
  canCreateJobOrder,
}: {
  id: string;
  csrfToken: string;
  canCreateJobOrder: boolean;
}): JSX.Element {
  const checklist = useQuery({
    queryKey: tripKeys.detail(id),
    queryFn: ({ signal }) => getTrip(id, signal),
    retry: (count, error) =>
      !(error instanceof ApiError && error.status === 404) && count < 2,
  });
  if (checklist.isPending)
    return <Skeleton className="h-96 w-full rounded-xl" />;
  if (checklist.isError)
    return checklist.error instanceof ApiError &&
      checklist.error.status === 404 ? (
      <EmptyState title="Checklist not found" />
    ) : (
      <ErrorState retry={() => void checklist.refetch()} />
    );
  const trip = checklist.data;
  return (
    <section className="min-w-0 space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <Link
            href={checklistsPath}
            className="text-sm text-muted-foreground hover:underline"
          >
            Checklists
          </Link>
          <h1 className="flex flex-wrap items-center gap-3 text-2xl font-semibold tracking-tight">
            Trip checklist <PlateChip>{trip.vehicle.plateNumber}</PlateChip>
          </h1>
          <ChecklistBadges checklist={trip} />
        </div>
        <Actions
          trip={trip}
          csrfToken={csrfToken}
          canCreateJobOrder={canCreateJobOrder}
        />
      </header>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <TripFacts trip={trip} />
        <DetailCard>
          {/* Not a DetailSection: its <dl> can't hold the grid's list. */}
          <section aria-labelledby="inspection-heading" className="py-2">
            <h2
              id="inspection-heading"
              className="px-5 pt-3 pb-1 text-sm font-semibold sm:px-6"
            >
              Inspection
            </h2>
            <InspectionGrid
              inspection={trip.inspection}
              size="default"
              className="px-5 sm:px-6"
            />
          </section>
        </DetailCard>
      </div>
    </section>
  );
}

function Actions({
  trip,
  csrfToken,
  canCreateJobOrder,
}: {
  trip: Trip;
  csrfToken: string;
  canCreateJobOrder: boolean;
}) {
  const [dialog, setDialog] = useState<'edit' | 'complete' | null>(null);
  const canUpdate = trip.allowedActions.includes('update');
  const close = () => setDialog(null);
  return (
    <div className="flex flex-wrap gap-2">
      {canCreateJobOrder && trip.hasIssues && (
        <Button asChild>
          <Link href={'/job-orders/new?fromChecklist=' + trip.id}>
            <ClipboardPlus aria-hidden />
            Create job order
          </Link>
        </Button>
      )}
      {canUpdate && trip.status === 'OPEN' && (
        <Button variant="outline" onClick={() => setDialog('complete')}>
          <Route aria-hidden />
          Complete for the driver
        </Button>
      )}
      {canUpdate && (
        <Button variant="outline" onClick={() => setDialog('edit')}>
          <Pencil aria-hidden />
          Edit
        </Button>
      )}
      <ActionDialog
        open={dialog === 'edit'}
        onClose={close}
        size="lg"
        title="Edit checklist"
        description="A changed odometer reading needs a new photo."
      >
        <TripForm
          csrfToken={csrfToken}
          trip={trip}
          onDone={close}
          onCancel={close}
        />
      </ActionDialog>
      <ActionDialog
        open={dialog === 'complete'}
        onClose={close}
        size="md"
        title="Complete for the driver"
        description="Record the odometer out with a photo of the odometer."
      >
        <EndTripForm
          csrfToken={csrfToken}
          trip={trip}
          onDone={close}
          onCancel={close}
        />
      </ActionDialog>
    </div>
  );
}

function ActionDialog({
  open,
  onClose,
  size,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  size: 'md' | 'lg';
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        size={size}
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {open && children}
      </DialogContent>
    </Dialog>
  );
}

function TripFacts({ trip }: { trip: Trip }) {
  return (
    <DetailCard>
      <DetailSection title="Trip">
        <DetailRow label="Driver">{trip.driver.name}</DetailRow>
        <DetailRow label="Filed by">{trip.createdBy.name}</DetailRow>
        <DetailRow label="Started">
          {formatManilaDateTime(trip.startedAt)}
        </DetailRow>
        <DetailRow label="Route">
          {trip.origin.name} to {trip.destination.name}
        </DetailRow>
        <DetailRow label="Ended">
          {trip.completedAt && formatManilaDateTime(trip.completedAt)}
        </DetailRow>
        <DetailRow label="Distance">
          {trip.distance && (
            <span className="font-mono">{formatOdometer(trip.distance)}</span>
          )}
        </DetailRow>
      </DetailSection>
      <DetailSection title="Odometer">
        <OdometerReading
          label="Odometer in"
          reading={trip.odometerIn}
          photo={trip.odometerInPhoto}
        />
        <OdometerReading
          label="Odometer out"
          reading={trip.odometerOut}
          photo={trip.odometerOutPhoto}
        />
      </DetailSection>
      <DetailSection title="Notes">
        <DetailRow label="Tools">
          {trip.tools.length === 0
            ? undefined
            : trip.tools
                .map(
                  (tool) =>
                    `${tool.name} × ${tool.quantity}` +
                    (tool.condition === 'GOOD' ? '' : ' (needs attention)'),
                )
                .join(', ')}
        </DetailRow>
        <DetailRow label="Remarks">
          <span className="whitespace-pre-wrap">{trip.remarks}</span>
        </DetailRow>
        <DetailRow label="Comments">
          {trip.comments && (
            <span className="whitespace-pre-wrap">{trip.comments}</span>
          )}
        </DetailRow>
      </DetailSection>
    </DetailCard>
  );
}

/** A reading with its photo's thumbnail; the thumbnail opens the full photo (BR-28). */
function OdometerReading({
  label,
  reading,
  photo,
}: {
  label: string;
  reading: string | null;
  photo: OdometerPhoto | null;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <DetailRow label={label}>
      {reading && (
        <span className="flex items-center gap-3">
          <span className="font-mono">{formatOdometer(reading)}</span>
          {photo && (
            <Dialog open={isOpen} onOpenChange={setIsOpen}>
              <button
                type="button"
                onClick={() => setIsOpen(true)}
                className="overflow-hidden rounded-md border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                aria-label={`View the ${label.toLowerCase()} photo`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- private file behind the session cookie */}
                <img
                  src={
                    fileUrl(photo.id) + (photo.hasThumbnail ? '/thumbnail' : '')
                  }
                  alt=""
                  className="size-12 object-cover"
                />
              </button>
              <DialogContent size="lg">
                <DialogHeader>
                  <DialogTitle>
                    {label} · {formatOdometer(reading)}
                  </DialogTitle>
                  <DialogDescription>
                    The photo the reading was taken from.
                  </DialogDescription>
                </DialogHeader>
                {/* eslint-disable-next-line @next/next/no-img-element -- private file behind the session cookie */}
                <img
                  src={fileUrl(photo.id)}
                  alt={`${label} photo`}
                  className="max-h-[70vh] w-full rounded-lg object-contain"
                />
              </DialogContent>
            </Dialog>
          )}
        </span>
      )}
    </DetailRow>
  );
}
