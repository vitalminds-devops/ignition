'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import {
  ConfirmWarningsDialog,
  useWarningConfirmation,
} from '@/components/forms/confirm-warnings-dialog';
import { DecimalInput } from '@/components/forms/decimal-input';
import { CameraField } from '@/components/forms/file-upload-field';
import { showFormError } from '@/components/forms/form-errors';
import { Button } from '@/components/ui/button';
import { DialogBody, DialogFooter } from '@/components/ui/dialog';
import { getBrowserApi } from '@/lib/api-client';
import { formatOdometer } from '@/lib/formatters';
import { checklistUrl, tripKeys, tripUrl } from './api';
import { endTripSchema } from './schemas';
import type { EndTripValues } from './schemas';

const FIELDS = ['odometerOut', 'odometerOutPhotoId'] as const;

/** BR-29, shown as the driver types; the API saves the exact decimal. */
function liveDistance(odometerIn: string, odometerOut: string): string | null {
  if (!/^\d+(\.\d)?$/.test(odometerOut)) return null;
  const tenths = Math.round(Number(odometerOut) * 10 - Number(odometerIn) * 10);
  return tenths >= 0 ? formatOdometer(tenths / 10) : null;
}

/** §4.11 End trip: odometer out with a photo, the distance shown live (US-28). */
export function EndTripForm({
  csrfToken,
  trip,
  onDone,
  onCancel,
}: {
  csrfToken: string;
  trip: { id: string; odometerIn: string };
  /** Office Dialogs close instead of navigating to the driver's trip page. */
  onDone?: () => void;
  onCancel?: () => void;
}): JSX.Element {
  const router = useRouter();
  const queryClient = useQueryClient();
  const form = useForm<EndTripValues>({
    resolver: zodResolver(endTripSchema),
    defaultValues: { odometerOut: '', odometerOutPhotoId: '' },
  });
  const odometerOut = useWatch({ control: form.control, name: 'odometerOut' });
  const distance = liveDistance(trip.odometerIn, odometerOut);
  const confirmation = useWarningConfirmation<EndTripValues>(async (json) => {
    await getBrowserApi().request(checklistUrl(trip.id) + '/complete', {
      method: 'POST',
      csrfToken,
      json,
    });
    void queryClient.invalidateQueries({ queryKey: tripKeys.all });
    toast.success('Trip ended');
    if (onDone) onDone();
    else router.push(tripUrl(trip.id));
  });

  async function submit(values: EndTripValues): Promise<void> {
    try {
      await confirmation.submit(values);
    } catch (error) {
      showFormError(error, FIELDS, form.setError);
    }
  }

  const odometerInLine = (
    <p className="text-muted-foreground">
      Odometer in:{' '}
      <span className="font-mono">{formatOdometer(trip.odometerIn)}</span>
    </p>
  );
  const fields = (
    <>
      <Controller
        name="odometerOut"
        control={form.control}
        render={({ field, fieldState }) => (
          <DecimalInput
            label="Odometer out (km)"
            value={field.value}
            onChange={field.onChange}
            decimalPlaces={1}
            error={fieldState.error?.message}
          />
        )}
      />
      <div className="rounded-xl border p-4" aria-live="polite">
        <p className="text-sm text-muted-foreground">Trip distance</p>
        <p className="font-mono text-2xl font-semibold">{distance ?? '—'}</p>
      </div>
      <Controller
        name="odometerOutPhotoId"
        control={form.control}
        render={({ field, fieldState }) => (
          <CameraField
            category="ODOMETER_PHOTO"
            label="Photo of the odometer"
            csrfToken={csrfToken}
            value={field.value || null}
            onChange={(id) => field.onChange(id ?? '')}
            error={fieldState.error?.message}
          />
        )}
      />
      <ConfirmWarningsDialog
        warnings={confirmation.confirmation?.warnings ?? null}
        onConfirm={confirmation.confirm}
        onCancel={confirmation.cancel}
        onError={(error) => {
          confirmation.cancel();
          showFormError(error, FIELDS, form.setError);
        }}
      />
    </>
  );
  const isSubmitting = form.formState.isSubmitting;

  if (onDone)
    return (
      <form
        noValidate
        onSubmit={(event) => void form.handleSubmit(submit)(event)}
        className="flex min-h-0 flex-1 flex-col"
      >
        <DialogBody className="gap-6">
          {odometerInLine}
          {fields}
        </DialogBody>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={onCancel}
          >
            Cancel
          </Button>
          <Button type="submit" isPending={isSubmitting}>
            End trip
          </Button>
        </DialogFooter>
      </form>
    );

  return (
    <form
      noValidate
      onSubmit={(event) => void form.handleSubmit(submit)(event)}
      className="flex min-h-[calc(100svh-5rem)] flex-col"
    >
      <div className="flex-1 space-y-6">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight">End trip</h1>
          {odometerInLine}
        </div>
        {fields}
      </div>
      <div className="sticky bottom-0 -mx-4 mt-6 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Button
          type="submit"
          size="lg"
          className="h-12 w-full"
          isPending={isSubmitting}
        >
          End trip
        </Button>
      </div>
    </form>
  );
}
