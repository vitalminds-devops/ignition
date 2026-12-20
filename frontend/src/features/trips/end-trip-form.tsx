'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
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
import { useIdempotencyKey } from '@/components/forms/use-idempotency-key';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { DialogBody, DialogFooter } from '@/components/ui/dialog';
import { useDriverUserId } from '@/features/outbox/driver-user';
import {
  OutboxDraftNotice,
  SignInToSave,
} from '@/features/outbox/outbox-draft-notice';
import {
  OutboxDraftError,
  outboxEditorBlock,
} from '@/features/outbox/outbox-recovery';
import type { QueuedEntry } from '@/features/outbox/outbox-store';
import {
  QUEUED_MESSAGE,
  queueEntry,
  shouldQueue,
  toOutboxPhoto,
} from '@/features/outbox/queue-entry';
import type { PickedPhoto } from '@/features/outbox/queue-entry';
import { isUncertainSave, needsSignIn } from '@/features/outbox/send-outbox';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { formatManilaDateTime, formatOdometer } from '@/lib/formatters';
import { checklistUrl, tripKeys, tripUrl } from './api';
import type { VehicleRef } from './api';
import { endTripSchema } from './schemas';
import type { EndTripValues } from './schemas';

const FIELDS = ['odometerOut', 'odometerOutPhotoId'] as const;

/** AC-28.3, same as the API's `tripDistanceWarning`. */
const HIGH_TRIP_KM = 1_000;

function distanceTenths(odometerIn: string, odometerOut: string): number {
  return Math.round(Number(odometerOut) * 10 - Number(odometerIn) * 10);
}

/** BR-29, shown as the driver types; the API saves the exact decimal. */
function liveDistance(odometerIn: string, odometerOut: string): string | null {
  if (!/^\d+(\.\d)?$/.test(odometerOut)) return null;
  const tenths = distanceTenths(odometerIn, odometerOut);
  return tenths >= 0 ? formatOdometer(tenths / 10) : null;
}

/** The > 1,000 km confirmation, raised on the phone for a queued end trip (AC-42.1). */
function highDistanceWarning(
  odometerIn: string,
  odometerOut: string,
): ApiError | null {
  const km = distanceTenths(odometerIn, odometerOut) / 10;
  if (km <= HIGH_TRIP_KM) return null;
  return new ApiError(422, {
    code: 'CONFIRMATION_REQUIRED',
    message: 'Confirm the warnings to save.',
    details: [
      {
        field: 'odometerOut',
        code: 'TRIP_DISTANCE_HIGH',
        message: `This trip is ${km.toFixed(1)} km, over 1,000 km. Check the odometer out.`,
      },
    ],
  });
}

/** Driver pages only: how a queued end trip refers to its trip and what it shows. */
export interface EndTripQueue {
  /** The start's local id while the start itself waits in the outbox. */
  startLocalId: string | null;
  vehicle: VehicleRef;
  /** A queued end trip being edited from Needs attention. */
  editing?: QueuedEntry;
}

type EndTripBody = EndTripValues & { confirmWarnings?: string[] };

/** §4.11 End trip: odometer out with a photo, the distance shown live (US-28). */
export function EndTripForm({
  csrfToken,
  trip,
  queue,
  blocked,
  onDone,
  onCancel,
}: {
  csrfToken: string;
  /** `id` is null for a trip started offline that's still in the outbox. */
  trip: { id: string | null; odometerIn: string; startedAt?: string };
  queue?: EndTripQueue;
  blocked?: string;
  /** Office Dialogs close instead of navigating to the driver's trip page. */
  onDone?: () => void;
  onCancel?: () => void;
}): JSX.Element {
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = useDriverUserId();
  const idempotencyKey = useIdempotencyKey();
  const editing = queue?.editing;
  const editBlock = blocked ?? (editing && outboxEditorBlock(editing));
  const [failure, setFailure] = useState('');
  const [signInNeeded, setSignInNeeded] = useState(false);
  const [photo, setPhoto] = useState<PickedPhoto | undefined>(
    editing?.photos[0] && {
      file: editing.photos[0].file,
      fileId: editing.photos[0].fileId,
    },
  );
  const form = useForm<EndTripValues>({
    resolver: zodResolver(endTripSchema),
    defaultValues: {
      odometerOut: String(editing?.payload.odometerOut ?? ''),
      odometerOutPhotoId: editing ? crypto.randomUUID() : '',
    },
  });
  const odometerOut = useWatch({ control: form.control, name: 'odometerOut' });
  const distance = liveDistance(trip.odometerIn, odometerOut);
  const canQueue = !!queue && !!userId && !!photo;

  async function queueEnd(
    json: EndTripBody,
    capturedAt: string,
  ): Promise<void> {
    if (!queue || !userId || !photo)
      throw new Error('Only a driver can queue.');
    const warning = !json.confirmWarnings?.length
      ? highDistanceWarning(trip.odometerIn, json.odometerOut)
      : null;
    if (warning) throw warning;
    await queueEntry(
      userId,
      {
        kind: 'END_TRIP',
        payload: { odometerOut: json.odometerOut },
        photos: [toOutboxPhoto('odometerOutPhotoId', 'ODOMETER_PHOTO', photo)],
        summary: { vehicle: queue.vehicle, odometerIn: trip.odometerIn },
        idempotencyKey,
        confirmWarnings: json.confirmWarnings ?? [],
        checklistId: trip.id,
        startLocalId: queue.startLocalId,
      },
      editing,
      capturedAt,
    );
    toast.success(QUEUED_MESSAGE);
    router.push(editing ? '/m/outbox' : '/m');
  }

  async function endOnline(id: string, json: EndTripBody): Promise<void> {
    const token = signInNeeded
      ? (await getBrowserApi().request<{ csrfToken: string }>('/auth/me'))
          .csrfToken
      : csrfToken;
    await getBrowserApi().request(checklistUrl(id) + '/complete', {
      method: 'POST',
      csrfToken: token,
      json,
      headers: { 'Idempotency-Key': idempotencyKey },
    });
    void queryClient.invalidateQueries({ queryKey: tripKeys.all });
    toast.success('Trip ended');
    if (onDone) onDone();
    else router.push(tripUrl(id));
  }

  const confirmation = useWarningConfirmation<EndTripValues>(async (json) => {
    const isQueued =
      canQueue &&
      (!!editing || !trip.id || (await shouldQueue(userId, [photo])));
    if (isQueued || !trip.id) {
      const capturedAt = editing?.capturedAt ?? new Date().toISOString();
      if (
        !editing &&
        trip.startedAt &&
        Date.parse(capturedAt) < Date.parse(trip.startedAt)
      ) {
        throw new OutboxDraftError(
          `Try again at ${formatManilaDateTime(trip.startedAt)} Manila time, when the recorded trip starts.`,
        );
      }
      await queueEnd(json, capturedAt);
      return;
    }
    const attemptedAt = new Date().toISOString();
    try {
      await endOnline(trip.id, json);
    } catch (error) {
      if (!canQueue || !isUncertainSave(error)) throw error;
      // Lost signal mid-save: the same Idempotency-Key and photo id go in the outbox.
      await queueEnd(json, attemptedAt);
    }
  });

  async function submit(values: EndTripValues): Promise<void> {
    if (editBlock) return;
    setFailure('');
    if (distanceTenths(trip.odometerIn, values.odometerOut) < 0) {
      form.setError('odometerOut', {
        message: `Enter at least the odometer in, ${formatOdometer(trip.odometerIn)}.`,
      });
      return;
    }
    try {
      await confirmation.submit(values);
    } catch (error) {
      showSaveError(error);
    }
  }

  function showSaveError(error: unknown): void {
    if (needsSignIn(error)) setSignInNeeded(true);
    else if (
      error instanceof OutboxDraftError ||
      (error instanceof ApiError && error.code === 'TRIP_START_IN_FUTURE')
    ) {
      setFailure(error.message);
    } else showFormError(error, FIELDS, form.setError);
  }

  const odometerInLine = (
    <p className="text-muted-foreground">
      Odometer in:{' '}
      <span className="font-mono">{formatOdometer(trip.odometerIn)}</span>
    </p>
  );
  const fields = (
    <>
      {editing && (
        <p>Captured {formatManilaDateTime(editing.capturedAt)} Manila time</p>
      )}
      {editBlock && (
        <OutboxDraftNotice message={editBlock} photo={photo?.file} />
      )}
      {signInNeeded && <SignInToSave />}
      {failure && (
        <Alert variant="destructive">
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      )}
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
            disabled={!!editBlock}
            category="ODOMETER_PHOTO"
            label="Photo of the odometer"
            csrfToken={csrfToken}
            value={field.value || null}
            onChange={(id) => field.onChange(id ?? '')}
            onFile={
              queue && userId
                ? (picked) => setPhoto(picked ?? undefined)
                : undefined
            }
            isOnPhone={!!photo && !photo.fileId}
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
          showSaveError(error);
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
        <DialogBody className="gap-6" data-tour="checklist-complete-reading">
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
          <Button
            type="submit"
            isPending={isSubmitting}
            disabled={!!editBlock}
            data-tour="checklist-complete-save"
          >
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
        <div className="space-y-6" data-tour="end-trip-reading">
          {fields}
        </div>
      </div>
      <div className="sticky bottom-0 -mx-4 mt-6 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Button
          type="submit"
          size="lg"
          className="h-12 w-full"
          isPending={isSubmitting}
          disabled={!!editBlock}
          data-tour="end-trip-submit"
        >
          End trip
        </Button>
      </div>
    </form>
  );
}
