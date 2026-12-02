'use client';

import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import type { VehicleRef } from '@/features/trips/api';
import { driverWashPath } from './api';
import { CarWashForm } from './car-wash-form';

export function DriverCarWash({
  csrfToken,
  assignedVehicle,
}: {
  csrfToken: string;
  assignedVehicle: VehicleRef | null;
}): JSX.Element {
  const router = useRouter();
  const backToList = () => router.replace(driverWashPath);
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
          <SheetTitle className="text-2xl">New car wash</SheetTitle>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col px-4 pb-[env(safe-area-inset-bottom)]">
          <CarWashForm
            mode="driver"
            csrfToken={csrfToken}
            assignedVehicle={assignedVehicle}
            onCancel={backToList}
            onSaved={backToList}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
