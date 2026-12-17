'use client';

import { Pencil, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import { vehiclesPath } from './api';
import type { Vehicle } from './api';
import { VehicleForm } from './vehicle-form';

/** New vehicle from the list; opens the profile once it's registered. Outside clicks never close it, so typed values are not lost. */
export function AddVehicleDialog({ csrfToken }: { csrfToken: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button data-tour="vehicle-create">
          <Plus aria-hidden />
          New vehicle
        </Button>
      </DialogTrigger>
      <DialogContent
        size="lg"
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>New vehicle</DialogTitle>
          <DialogDescription>
            Register a Company vehicle or a staff-owned Personal vehicle.
          </DialogDescription>
          <TutorialReplayLink
            id="action:vehicle.create"
            className="-ml-3 self-start"
          />
        </DialogHeader>
        <VehicleForm
          csrfToken={csrfToken}
          onCancel={() => setOpen(false)}
          onSaved={(saved) => {
            setOpen(false);
            router.push(vehiclesPath + '/' + saved.id);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

/** Edit vehicle on the profile: the button and its Dialog. */
export function EditVehicleButton({
  vehicle,
  csrfToken,
}: {
  vehicle: Vehicle;
  csrfToken: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <EditVehicleDialog
      vehicle={vehicle}
      csrfToken={csrfToken}
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button>
          <Pencil aria-hidden />
          Edit vehicle
        </Button>
      }
    />
  );
}

/**
 * Edit a vehicle; its profile and the list update from the query cache.
 * Without a `trigger`, `returnFocus` moves focus on close (e.g. to a row menu).
 */
export function EditVehicleDialog({
  vehicle,
  csrfToken,
  open,
  onOpenChange,
  trigger,
  returnFocus,
}: {
  vehicle: Vehicle;
  csrfToken: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger?: ReactNode;
  returnFocus?: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent
        size="lg"
        onPointerDownOutside={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => {
          if (!returnFocus) return;
          event.preventDefault();
          returnFocus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Edit {vehicle.plateNumber}</DialogTitle>
          <DialogDescription>
            Update the vehicle&apos;s details.
          </DialogDescription>
          <TutorialReplayLink
            id="action:vehicle.edit"
            className="-ml-3 self-start"
          />
        </DialogHeader>
        <VehicleForm
          vehicle={vehicle}
          csrfToken={csrfToken}
          onCancel={() => onOpenChange(false)}
          onSaved={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
