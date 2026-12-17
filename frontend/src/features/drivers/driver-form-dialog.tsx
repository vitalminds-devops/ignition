'use client';

import { Plus } from 'lucide-react';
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
import { driverName, driverUrl } from './api';
import type { Driver } from './api';
import { DriverForm } from './driver-form';

/** New driver from the list; opens the driver once saved. Outside clicks never close it. */
export function AddDriverDialog({ csrfToken }: { csrfToken: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button data-tour="driver-create">
          <Plus aria-hidden />
          New driver
        </Button>
      </DialogTrigger>
      <DialogContent
        size="lg"
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>New driver</DialogTitle>
          <DialogDescription>
            Add the driver and their license, front and back.
          </DialogDescription>
          <TutorialReplayLink
            id="action:driver.create"
            className="-ml-3 self-start"
          />
        </DialogHeader>
        <DriverForm
          csrfToken={csrfToken}
          onCancel={() => setOpen(false)}
          onSaved={(saved) => {
            setOpen(false);
            router.push(driverUrl(saved.id));
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

/**
 * Edit a driver; the page and the list update from the query cache. Without a
 * `trigger`, `returnFocus` moves focus on close (e.g. to a row menu).
 */
export function EditDriverDialog({
  driver,
  csrfToken,
  open,
  onOpenChange,
  trigger,
  returnFocus,
}: {
  driver: Driver;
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
          <DialogTitle>Edit {driverName(driver)}</DialogTitle>
          <DialogDescription>
            Update the driver&apos;s details and license.
          </DialogDescription>
          <TutorialReplayLink
            id="action:driver.edit"
            className="-ml-3 self-start"
          />
        </DialogHeader>
        <DriverForm
          driver={driver}
          csrfToken={csrfToken}
          onCancel={() => onOpenChange(false)}
          onSaved={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
