'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  CancelButton,
  UnsavedChanges,
} from '@/components/forms/unsaved-changes';
import { DatePicker } from '@/components/forms/date-picker';
import { FileUploadField } from '@/components/forms/file-upload-field';
import { showFormError } from '@/components/forms/form-errors';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import type { TutorialStep } from '@/features/tutorials/tutorial-model';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { formatManilaDate, parseCalendarDay } from '@/lib/formatters';
import { driverKeys, driverLicensesUrl, driverLicenseUrl } from './api';
import type { DriverLicense } from './api';

const FIELDS = ['expiresOn', 'frontFileId', 'backFileId'] as const;

function licenseFormSchema(currentExpiry: string | undefined) {
  const isAdd = currentExpiry !== undefined;
  return z
    .strictObject({
      expiresOn: z
        .string()
        .refine((day) => !!parseCalendarDay(day), 'Choose the expiry date.'),
      frontFileId: z.string(),
      backFileId: z.string(),
    })
    .superRefine((values, ctx) => {
      // AC-47.2, checked again by the API.
      if (isAdd && values.expiresOn && values.expiresOn <= currentExpiry)
        ctx.addIssue({
          code: 'custom',
          path: ['expiresOn'],
          message: `The expiry date must be after the current license's expiry, ${currentExpiry}.`,
        });
      if (isAdd && !values.frontFileId)
        ctx.addIssue({
          code: 'custom',
          path: ['frontFileId'],
          message: 'Attach the front of the license.',
        });
      if (isAdd && !values.backFileId)
        ctx.addIssue({
          code: 'custom',
          path: ['backFileId'],
          message: 'Attach the back of the license.',
        });
    });
}

type LicenseFormValues = z.infer<ReturnType<typeof licenseFormSchema>>;

const ADD_STEPS: TutorialStep[] = [
  {
    target: 'license-expiry',
    title: 'Enter the new expiry',
    body: 'It must be after the current license’s expiry. The new license then counts for status, reminders, and assignments.',
  },
  {
    target: 'license-images',
    title: 'Attach the front and back',
    body: 'Upload a PDF, JPG, or PNG of each side, up to 5 MB.',
  },
  {
    target: 'license-save',
    title: 'Save the renewal',
    body: 'The old license stays in the history.',
  },
];

const EDIT_STEPS: TutorialStep[] = [
  {
    target: 'license-expiry',
    title: 'Correct the expiry',
    body: 'Every correction is recorded in the audit log.',
  },
  {
    target: 'license-images',
    title: 'Replace an image if needed',
    body: 'Leave a side empty to keep the current file. A replaced image stays on record.',
  },
  {
    target: 'license-save',
    title: 'Save the license',
    body: 'Only the fields you changed are saved.',
  },
];

/** Refreshes everything a license change can move: the driver's expiry, its status, and the history. */
export function refreshDriverLicenses(
  queryClient: QueryClient,
  driverId: string,
): Promise<unknown> {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: driverKeys.licenses(driverId) }),
    queryClient.invalidateQueries({ queryKey: driverKeys.detail(driverId) }),
    queryClient.invalidateQueries({ queryKey: driverKeys.history(driverId) }),
    queryClient.invalidateQueries({ queryKey: driverKeys.lists }),
  ]);
}

type LicenseFormProps =
  | { driverId: string; currentExpiry: string; license?: undefined }
  | { driverId: string; license: DriverLicense; currentExpiry?: undefined };

/** Add renewed license or Edit license (§4.7a, US-47). */
export function LicenseDialog({
  trigger,
  csrfToken,
  ...props
}: LicenseFormProps & { csrfToken: string; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        {open && (
          <LicenseForm
            {...props}
            csrfToken={csrfToken}
            onDone={() => setOpen(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

export function LicenseForm({
  driverId,
  license,
  currentExpiry,
  csrfToken,
  onDone,
}: LicenseFormProps & { csrfToken: string; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState('');
  const [uploads, setUploads] = useState(0);
  const form = useForm<LicenseFormValues>({
    resolver: zodResolver(licenseFormSchema(currentExpiry)),
    defaultValues: {
      expiresOn: license?.expiresOn ?? '',
      frontFileId: '',
      backFileId: '',
    },
  });
  const { isSubmitting, isDirty, dirtyFields } = form.formState;
  const tutorialId = license
    ? 'action:driver-license.edit'
    : 'action:driver-license.add';
  useTutorial({
    id: tutorialId,
    label: license ? 'Edit license' : 'Add renewed license',
    steps: license ? EDIT_STEPS : ADD_STEPS,
  });

  async function submit(values: LicenseFormValues): Promise<void> {
    setMessage('');
    const json = Object.fromEntries(
      FIELDS.filter(
        (field) => values[field] && (!license || dirtyFields[field]),
      ).map((field) => [field, values[field]]),
    );
    try {
      await getBrowserApi().request<DriverLicense>(
        license ? driverLicenseUrl(license.id) : driverLicensesUrl(driverId),
        { method: license ? 'PATCH' : 'POST', csrfToken, json },
      );
      await refreshDriverLicenses(queryClient, driverId);
      toast.success(license ? 'License saved' : 'Renewed license added');
      onDone();
    } catch (error) {
      if (error instanceof ApiError && !error.details.length)
        setMessage(error.message);
      else showFormError(error, FIELDS, form.setError);
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void form.handleSubmit(submit)(event)}
      className="contents"
    >
      <DialogHeader>
        <DialogTitle>
          {license ? 'Edit license' : 'Add renewed license'}
        </DialogTitle>
        <DialogDescription>
          {license
            ? 'Corrections are recorded, and the replaced image stays on record.'
            : `The current license expires on ${formatManilaDate(currentExpiry ?? '')}. The renewal must expire later.`}
        </DialogDescription>
        <TutorialReplayLink id={tutorialId} className="-ml-3 self-start" />
      </DialogHeader>
      <DialogBody className="gap-4">
        {message && (
          <Alert variant="destructive">
            <AlertDescription>{message}</AlertDescription>
          </Alert>
        )}
        <div data-tour="license-expiry">
          <Controller
            name="expiresOn"
            control={form.control}
            render={({ field, fieldState }) => (
              <DatePicker
                label="Expires on"
                value={field.value}
                ref={field.ref}
                onChange={(value) => field.onChange(value ?? '')}
                error={fieldState.error?.message}
              />
            )}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2" data-tour="license-images">
          {(
            [
              ['frontFileId', 'License front'],
              ['backFileId', 'License back'],
            ] as const
          ).map(([name, label]) => (
            <Controller
              key={name}
              name={name}
              control={form.control}
              render={({ field, fieldState }) => (
                <FileUploadField
                  category="LICENSE_IMAGE"
                  label={license ? `Replace ${label.toLowerCase()}` : label}
                  csrfToken={csrfToken}
                  value={field.value || null}
                  onChange={(value) => field.onChange(value ?? '')}
                  onPendingChange={(pending) =>
                    setUploads((count) => count + (pending ? 1 : -1))
                  }
                  error={fieldState.error?.message}
                />
              )}
            />
          ))}
        </div>
      </DialogBody>
      <DialogFooter>
        <CancelButton onClick={onDone} disabled={isSubmitting} />
        <Button
          type="submit"
          data-tour="license-save"
          isPending={isSubmitting}
          disabled={uploads > 0}
        >
          {license ? 'Save license' : 'Add license'}
        </Button>
      </DialogFooter>
      <UnsavedChanges when={isDirty} />
    </form>
  );
}
