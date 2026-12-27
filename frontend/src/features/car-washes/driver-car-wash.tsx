'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import type { JSX } from 'react';
import { EmptyState } from '@/components/page-states';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { useOutboxDraft, useOutboxEntries } from '@/features/outbox/use-outbox';
import { useTripContext } from '@/features/trips/offline-context';
import type { VehicleRef } from '@/features/trips/api';
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { askBeforeLeaving } from '@/lib/unsaved-changes';
import { driverWashPath } from './api';
import { CarWashForm } from './car-wash-form';

const NEW_WASH_TUTORIAL = [
  {
    target: 'wash-fields',
    title: 'Fill in the wash',
    body: 'Your assigned vehicle is filled in. Add the date and location, take a photo of the washed vehicle, and add notes if needed.',
  },
  {
    target: 'wash-actions',
    title: 'Record the car wash',
    body: 'Tap Record car wash to file it. With no signal, it waits in the Outbox.',
  },
];

/**
 * `/m/wash/new`, and `?entry={localId}` to edit a queued car wash (AC-43.1). The
 * assigned vehicle comes from the trip context, so the form opens offline (AC-42.6).
 */
export function DriverCarWash({
  csrfToken,
}: {
  csrfToken: string;
}): JSX.Element {
  // A form tutorial: the page and the sheet over Wash both open inside a Sheet,
  // where a page tutorial would wait for the dialog to close.
  useTutorial({
    id: 'page:wash-new',
    label: 'This page',
    kind: 'form',
    steps: NEW_WASH_TUTORIAL,
  });
  const router = useRouter();
  const entryId = useSearchParams().get('entry');
  const context = useTripContext();
  const outbox = useOutboxEntries();
  const backToList = () =>
    router.replace(entryId ? '/m/outbox' : driverWashPath);
  const { entry: editing, blocked } = useOutboxDraft(
    outbox.entries,
    entryId,
    'CAR_WASH',
  );
  const assigned = context.data?.assignedVehicle;
  const assignedVehicle: VehicleRef | null = assigned
    ? {
        id: assigned.id,
        plateNumber: assigned.plateNumber,
        brand: assigned.brand,
        model: assigned.model,
      }
    : null;
  const isLoading = context.isPending || outbox.isPending;
  let body: JSX.Element;
  if (isLoading) body = <Skeleton className="h-80 w-full rounded-xl" />;
  else if (entryId && !editing)
    body = <EmptyState title="This entry is no longer in the Outbox" />;
  else
    body = (
      <CarWashForm
        key={editing?.localId}
        mode="driver"
        csrfToken={csrfToken}
        assignedVehicle={assignedVehicle}
        editing={editing}
        blocked={blocked}
        onCancel={backToList}
        onSaved={backToList}
      />
    );
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) askBeforeLeaving(backToList);
      }}
    >
      <SheetContent
        side="bottom"
        className="h-[82dvh] max-h-[82dvh] gap-0 overflow-hidden rounded-t-2xl px-0 pb-0 sm:max-w-none"
      >
        <div
          aria-hidden
          className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-muted"
        />
        <SheetHeader className="shrink-0 flex-row items-center justify-between gap-2 pt-4 pr-12 pb-3 pl-5">
          <SheetTitle asChild className="text-2xl">
            <h1>{editing ? 'Edit car wash' : 'New car wash'}</h1>
          </SheetTitle>
          <TutorialReplayLink id="page:wash-new" />
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col px-4 pb-[env(safe-area-inset-bottom)]">
          {body}
        </div>
      </SheetContent>
    </Sheet>
  );
}
