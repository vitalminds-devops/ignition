'use client';

import { useQuery } from '@tanstack/react-query';
import { CircleAlert, ClipboardPlus, Inbox, Pencil, Route } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { JSX } from 'react';
import { StatusBadge } from '@/components/status-badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { filePreviewUrl, fileUrl } from '@/features/compliance/api';
import { getTrip, tripKeys } from '@/features/trips/api';
import type { OdometerPhoto } from '@/features/trips/api';
import { EndTripForm } from '@/features/trips/end-trip-form';
import { inspectionItems, resultLabels } from '@/features/trips/api';
import { TripForm } from '@/features/trips/trip-form';
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import { Tutorial, useTutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError } from '@/lib/api-client';
import { formatManilaDateTime, formatOdometer } from '@/lib/formatters';
import { checklistsPath } from './api';
import { PHOTO_VIEW_TUTORIAL } from '@/features/car-washes/car-wash-photo';
import { ChecklistBadges } from './checklist-columns';
import {
  COMPLETE_CHECKLIST_TUTORIAL,
  EDIT_CHECKLIST_TUTORIAL,
} from './checklist-tutorials';

const CHECKLIST_TUTORIAL = [
  {
    target: 'checklist-job-order',
    title: 'Create a job order',
    body: 'Turn the reported issues into a draft job order linked to this checklist.',
  },
  {
    target: 'checklist-complete',
    title: 'Complete for the driver',
    body: 'End the trip with the odometer out when the driver could not.',
  },
  {
    target: 'checklist-edit',
    title: 'Correct the checklist',
    body: 'Correct the trip details, odometer readings, or inspection answers.',
  },
  {
    target: 'checklist-odometer',
    title: 'Check the odometer',
    body: 'Compare each reading with the photo it was taken from.',
  },
];

/** `/checklists/{id}`: trip facts, inspection, photos, and office actions. */
export function ChecklistDetail({
  id,
  csrfToken,
  canCreateJobOrder,
}: {
  id: string;
  csrfToken: string;
  canCreateJobOrder: boolean;
}): JSX.Element {
  useTutorial({
    id: 'page:checklist-detail',
    label: 'This page',
    steps: CHECKLIST_TUTORIAL,
  });
  const [dialog, setDialog] = useState<'edit' | 'complete' | null>(null);
  const [photoOpen, setPhotoOpen] = useState<'in' | 'out' | null>(null);
  const checklist = useQuery({
    queryKey: tripKeys.detail(id),
    queryFn: ({ signal }) => getTrip(id, signal),
    retry: (count, error) =>
      !(error instanceof ApiError && error.status === 404) && count < 2,
  });

  if (checklist.isPending) {
    return (
      <Card>
        <CardContent className="space-y-4 pt-6">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </CardContent>
      </Card>
    );
  }
  if (checklist.isError) {
    return checklist.error instanceof ApiError &&
      checklist.error.status === 404 ? (
      <Empty className="min-h-52 border bg-card">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Inbox aria-hidden />
          </EmptyMedia>
          <EmptyTitle>Checklist not found</EmptyTitle>
          <EmptyDescription>
            This trip checklist may have been removed or you may not have
            access.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    ) : (
      <Alert variant="destructive">
        <CircleAlert aria-hidden />
        <AlertTitle>Could not load checklist</AlertTitle>
        <AlertDescription>
          <p>Try again. The checklist details could not be retrieved.</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => void checklist.refetch()}
          >
            Try again
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  const trip = checklist.data;
  const canUpdate = trip.allowedActions.includes('update');
  const readings: {
    key: 'in' | 'out';
    label: string;
    value: string | null;
    photo: OdometerPhoto | null;
  }[] = [
    {
      key: 'in',
      label: 'Odometer in',
      value: trip.odometerIn,
      photo: trip.odometerInPhoto,
    },
    {
      key: 'out',
      label: 'Odometer out',
      value: trip.odometerOut,
      photo: trip.odometerOutPhoto,
    },
  ];

  return (
    <section className="min-w-0 space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-3">
          <Link
            href={checklistsPath}
            className="text-sm text-muted-foreground hover:underline"
          >
            Checklists
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">
              Trip checklist
            </h1>
            <Badge variant="outline" className="font-mono">
              {trip.vehicle.plateNumber}
            </Badge>
          </div>
          <ChecklistBadges checklist={trip} />
        </div>
        <div className="flex flex-wrap gap-2">
          {canCreateJobOrder && trip.hasIssues && (
            <Button asChild data-tour="checklist-job-order">
              <Link href={'/job-orders/new?fromChecklist=' + trip.id}>
                <ClipboardPlus aria-hidden />
                Create job order
              </Link>
            </Button>
          )}
          {canUpdate && trip.status === 'OPEN' && (
            <Button
              variant="outline"
              onClick={() => setDialog('complete')}
              data-tour="checklist-complete"
            >
              <Route aria-hidden />
              Complete for the driver
            </Button>
          )}
          {canUpdate && (
            <Button
              variant="outline"
              onClick={() => setDialog('edit')}
              data-tour="checklist-edit"
            >
              <Pencil aria-hidden />
              Edit
            </Button>
          )}
        </div>
      </header>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(18rem,2fr)]">
        <div className="grid content-start gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Trip details</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-x-6 sm:grid-cols-2">
                {[
                  ['Driver', trip.driver.name],
                  ['Filed by', trip.createdBy.name],
                  ['Started', formatManilaDateTime(trip.startedAt)],
                  ['Route', `${trip.origin.name} to ${trip.destination.name}`],
                  [
                    'Ended',
                    trip.completedAt
                      ? formatManilaDateTime(trip.completedAt)
                      : '—',
                  ],
                  [
                    'Distance',
                    trip.distance ? formatOdometer(trip.distance) : '—',
                  ],
                ].map(([label, value]) => (
                  <div key={label} className="border-b py-3 last:border-0">
                    <dt className="text-sm text-muted-foreground">{label}</dt>
                    <dd className="mt-1 min-w-0 break-words font-medium">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>

          <Card data-tour="checklist-odometer">
            <CardHeader>
              <CardTitle>Odometer readings</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-4 sm:grid-cols-2">
                {readings.map(({ key, label, value, photo }) => (
                  <div key={key} className="rounded-lg border p-4">
                    <dt className="text-sm text-muted-foreground">{label}</dt>
                    <dd className="mt-2 flex items-center justify-between gap-3">
                      <span className="font-mono text-lg font-semibold tabular-nums">
                        {value ? formatOdometer(value) : '—'}
                      </span>
                      {photo && (
                        <Dialog
                          open={photoOpen === key}
                          onOpenChange={(open) =>
                            setPhotoOpen(open ? key : null)
                          }
                        >
                          <Button
                            type="button"
                            variant="outline"
                            className="h-12 w-12 overflow-hidden p-0"
                            aria-label={`View the ${label.toLowerCase()} photo`}
                            onClick={() => setPhotoOpen(key)}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element -- private file behind the session cookie */}
                            <img
                              crossOrigin="use-credentials"
                              src={
                                photo.hasThumbnail
                                  ? fileUrl(photo.id) + '/thumbnail'
                                  : filePreviewUrl(photo.id)
                              }
                              alt={`${label} photo`}
                              className="size-full object-cover"
                              onError={(event) => {
                                const previewUrl = filePreviewUrl(photo.id);
                                if (event.currentTarget.src !== previewUrl)
                                  event.currentTarget.src = previewUrl;
                              }}
                            />
                          </Button>
                          <DialogContent size="lg">
                            <Tutorial {...PHOTO_VIEW_TUTORIAL} />
                            <DialogHeader>
                              <DialogTitle>
                                {label} · {value && formatOdometer(value)}
                              </DialogTitle>
                              <DialogDescription>
                                The photo the reading was taken from.
                              </DialogDescription>
                              <TutorialReplayLink
                                id={PHOTO_VIEW_TUTORIAL.id}
                                className="-ml-3 self-start"
                              />
                            </DialogHeader>
                            {/* eslint-disable-next-line @next/next/no-img-element -- private file behind the session cookie */}
                            <img
                              data-tour="photo-view"
                              crossOrigin="use-credentials"
                              src={filePreviewUrl(photo.id)}
                              alt={`${label} photo`}
                              className="max-h-[70vh] w-full rounded-lg object-contain"
                            />
                          </DialogContent>
                        </Dialog>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Trip notes</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-x-6 sm:grid-cols-[10rem_minmax(0,1fr)]">
                <dt className="border-b py-3 text-sm text-muted-foreground">
                  Tools
                </dt>
                <dd className="border-b py-3">
                  {trip.tools.length
                    ? trip.tools
                        .map(
                          (tool) =>
                            `${tool.name} × ${tool.quantity}` +
                            (tool.condition === 'GOOD'
                              ? ''
                              : ' (needs attention)'),
                        )
                        .join(', ')
                    : '—'}
                </dd>
                <dt className="border-b py-3 text-sm text-muted-foreground">
                  Remarks
                </dt>
                <dd className="border-b py-3 whitespace-pre-wrap">
                  {trip.remarks || '—'}
                </dd>
                <dt className="py-3 text-sm text-muted-foreground">Comments</dt>
                <dd className="py-3 whitespace-pre-wrap">
                  {trip.comments || '—'}
                </dd>
              </dl>
            </CardContent>
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Inspection</CardTitle>
          </CardHeader>
          <CardContent>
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
      </div>

      <Dialog
        open={dialog === 'edit'}
        onOpenChange={(open) => !open && setDialog(null)}
      >
        <DialogContent
          size="lg"
          onPointerDownOutside={(event) => event.preventDefault()}
        >
          <Tutorial {...EDIT_CHECKLIST_TUTORIAL} />
          <DialogHeader>
            <DialogTitle>Edit checklist</DialogTitle>
            <DialogDescription>
              You can correct an odometer reading without a new photo.
            </DialogDescription>
            <TutorialReplayLink
              id={EDIT_CHECKLIST_TUTORIAL.id}
              className="-ml-3 self-start"
            />
          </DialogHeader>
          {dialog === 'edit' && (
            <TripForm
              csrfToken={csrfToken}
              trip={trip}
              onDone={() => setDialog(null)}
              onCancel={() => setDialog(null)}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={dialog === 'complete'}
        onOpenChange={(open) => !open && setDialog(null)}
      >
        <DialogContent
          size="md"
          onPointerDownOutside={(event) => event.preventDefault()}
        >
          <Tutorial {...COMPLETE_CHECKLIST_TUTORIAL} />
          <DialogHeader>
            <DialogTitle>Complete for the driver</DialogTitle>
            <DialogDescription>
              Record the odometer out with a photo of the odometer.
            </DialogDescription>
            <TutorialReplayLink
              id={COMPLETE_CHECKLIST_TUTORIAL.id}
              className="-ml-3 self-start"
            />
          </DialogHeader>
          {dialog === 'complete' && (
            <EndTripForm
              csrfToken={csrfToken}
              trip={trip}
              onDone={() => setDialog(null)}
              onCancel={() => setDialog(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
