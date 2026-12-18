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
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import type { TutorialRegistration } from '@/features/tutorials/tutorial-model';
import { Tutorial } from '@/features/tutorials/tutorial-provider';
import type { CarWash } from './api';
import { CarWashForm } from './car-wash-form';

const CREATE_TUTORIAL: TutorialRegistration = {
  id: 'action:car-wash.create',
  label: 'New car wash',
  steps: [
    {
      target: 'car-wash-details',
      title: 'Choose the vehicle and driver',
      body: 'Then add the wash date and where it was washed.',
    },
    {
      target: 'car-wash-photo',
      title: 'Attach a photo of the washed vehicle',
      body: 'Every wash needs one. It uploads before you can save.',
    },
    {
      target: 'car-wash-save',
      title: 'Record the car wash',
      body: 'It shows on Car washes and on the vehicle’s profile.',
    },
  ],
};

const EDIT_TUTORIAL: TutorialRegistration = {
  id: 'action:car-wash.edit',
  label: 'Edit car wash',
  steps: [
    {
      target: 'car-wash-details',
      title: 'Correct the wash details',
      body: 'Fix the vehicle, driver, date, location, or notes.',
    },
    {
      target: 'car-wash-photo',
      title: 'Replace the photo if it’s wrong',
      body: 'Select the current photo to check it first.',
    },
    {
      target: 'car-wash-save',
      title: 'Save the changes',
      body: 'The audit trail keeps the old values.',
    },
  ],
};

export function CarWashDialog({
  csrfToken,
  wash,
}: {
  csrfToken: string;
  wash?: CarWash;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const tutorial = wash ? EDIT_TUTORIAL : CREATE_TUTORIAL;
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
        <Tutorial {...tutorial} />
        <DialogHeader>
          <DialogTitle>{wash ? 'Edit car wash' : 'New car wash'}</DialogTitle>
          <DialogDescription>
            {wash
              ? 'Correct the wash record and its photo.'
              : 'Record a wash for a driver and attach a photo.'}
          </DialogDescription>
          <TutorialReplayLink id={tutorial.id} className="-ml-3 self-start" />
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
