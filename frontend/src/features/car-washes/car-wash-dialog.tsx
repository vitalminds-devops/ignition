'use client';

import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import type { JSX } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import type { CarWash } from './api';
import { CarWashForm } from './car-wash-form';

export function CarWashDialog({
  csrfToken,
  wash,
}: {
  csrfToken: string;
  wash?: CarWash;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button data-tour={wash ? 'car-wash-edit' : 'car-wash-create'}>
          {wash ? <Pencil aria-hidden /> : <Plus aria-hidden />}
          {wash ? 'Edit' : 'New car wash'}
        </Button>
      </DialogTrigger>
      <DialogContent
        size="lg"
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{wash ? 'Edit car wash' : 'New car wash'}</DialogTitle>
          <DialogDescription>
            {wash
              ? 'Correct the wash record and its photo.'
              : 'Record a wash for a driver and attach a photo.'}
          </DialogDescription>
        </DialogHeader>
        {open && (
          <CarWashForm
            mode="office"
            csrfToken={csrfToken}
            wash={wash}
            onSaved={close}
            onCancel={close}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
