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
import { useOutboxEntries } from '@/features/outbox/use-outbox';
import { useTripContext } from '@/features/trips/offline-context';
import type { VehicleRef } from '@/features/trips/api';
import { driverWashPath } from './api';
import { CarWashForm } from './car-wash-form';

/**
 * `/m/wash/new`, and `?entry={localId}` to edit a queued car wash (AC-43.1). The
 * assigned vehicle comes from the trip context, so the form opens offline (AC-42.6).
 */
export function DriverCarWash({
  csrfToken,
}: {
  csrfToken: string;
}): JSX.Element {
  const router = useRouter();
  const entryId = useSearchParams().get('entry');
  const context = useTripContext();
  const outbox = useOutboxEntries();
  const backToList = () =>
    router.replace(entryId ? '/m/outbox' : driverWashPath);
  const editing = outbox.entries.find(
    ({ localId, kind }) => localId === entryId && kind === 'CAR_WASH',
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
        mode="driver"
        csrfToken={csrfToken}
        assignedVehicle={assignedVehicle}
        editing={editing}
        onCancel={backToList}
        onSaved={backToList}
      />
    );
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) backToList();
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
        <SheetHeader className="shrink-0 px-5 pt-4 pb-3">
          <SheetTitle className="text-2xl">
            {editing ? 'Edit car wash' : 'New car wash'}
          </SheetTitle>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col px-4 pb-[env(safe-area-inset-bottom)]">
          {body}
        </div>
      </SheetContent>
    </Sheet>
  );
}
