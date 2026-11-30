'use client';

import { Pencil, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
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
        <Button>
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

/** Edit vehicle from the profile; the profile updates from the query cache. */
export function EditVehicleDialog({
  vehicle,
  csrfToken,
}: {
  vehicle: Vehicle;
  csrfToken: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Pencil aria-hidden />
          Edit vehicle
        </Button>
      </DialogTrigger>
      <DialogContent
        size="lg"
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Edit {vehicle.plateNumber}</DialogTitle>
          <DialogDescription>
            Update the vehicle&apos;s details.
          </DialogDescription>
        </DialogHeader>
        <VehicleForm
          vehicle={vehicle}
          csrfToken={csrfToken}
          onCancel={() => setOpen(false)}
          onSaved={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
