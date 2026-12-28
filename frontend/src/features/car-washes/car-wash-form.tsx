'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import type { JSX } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import {
  CancelButton,
  UnsavedChanges,
} from '@/components/forms/unsaved-changes';
import { Combobox } from '@/components/forms/combobox';
import { DatePicker } from '@/components/forms/date-picker';
import { CameraField } from '@/components/forms/file-upload-field';
import { showFormError } from '@/components/forms/form-errors';
import {
  describedBy,
  FormField,
  FormSection,
} from '@/components/forms/form-field';
import { useIdempotencyKey } from '@/components/forms/use-idempotency-key';
import { Button } from '@/components/ui/button';
import { DialogBody, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { driverName, listDrivers } from '@/features/drivers/api';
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
import type { VehicleRef } from '@/features/trips/api';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import {
  EARLIEST_WORK_DAY,
  formatManilaDate,
  manilaToday,
} from '@/lib/formatters';
import { useManilaToday } from '@/lib/use-manila-today';
import {
  carWashKeys,
  carWashesPath,
  carWashUrl,
  loadWashOptions,
  washVehicleLabel,
} from './api';
import type { CarWash } from './api';
import { CarWashPhoto } from './car-wash-photo';
import { useWashVehicles } from './use-wash-vehicles';
import { carWashFormSchema } from './schemas';
import type { CarWashFormValues } from './schemas';

const FIELDS = [
  'vehicleId',
  'driverId',
  'washDate',
  'location',
  'notes',
  'photoFileId',
] as const;
const BUSINESS_FIELDS: Partial<Record<string, (typeof FIELDS)[number]>> = {
  VEHICLE_NOT_COMPANY: 'vehicleId',
  VEHICLE_DISPOSED: 'vehicleId',
  DRIVER_INACTIVE: 'driverId',
  FILE_CATEGORY_MISMATCH: 'photoFileId',
};

type Mode =
  | {
      mode: 'driver';
      assignedVehicle: VehicleRef | null;
      /** A queued car wash being edited from Needs attention (AC-43.1). */
      editing?: QueuedEntry;
      wash?: never;
    }
  | {
      mode: 'office';
      assignedVehicle?: never;
      editing?: never;
      wash?: CarWash;
    };

interface WashBody {
  vehicleId: string;
  washDate: string;
  location: string;
  notes: string | null;
}

interface FormProps {
  csrfToken: string;
  onSaved: (wash: CarWash) => void;
  onCancel: () => void;
  blocked?: string;
}

type PickerOption = { value: string; label: string };

function withCurrent(
  options: PickerOption[],
  current?: PickerOption,
): PickerOption[] {
  return current && !options.some(({ value }) => value === current.value)
    ? [current, ...options]
    : options;
}

/** Shared by the Driver page and office Dialog (§4.12). */
export function CarWashForm({
  mode,
  assignedVehicle,
  editing,
  wash,
  csrfToken,
  onSaved,
  onCancel,
  blocked,
}: FormProps & Mode): JSX.Element {
  const today = useManilaToday();
  const [isUploading, setIsUploading] = useState(false);
  const [signInNeeded, setSignInNeeded] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const editBlock = blocked ?? (editing && outboxEditorBlock(editing));
  const office = mode === 'office';
  const initialVehicle =
    wash?.vehicle ?? editing?.summary.vehicle ?? assignedVehicle;
  const userId = useDriverUserId();
  const router = useRouter();
  const idempotencyKey = useIdempotencyKey();
  const queryClient = useQueryClient();
  const id = useId();
  const locationId = id + '-location';
  const notesId = id + '-notes';
  // The outbox holds the body this form wrote when it queued the entry.
  const queued = editing?.payload as WashBody | undefined;
  const captureDay = editing
    ? manilaToday(new Date(editing.capturedAt))
    : undefined;
  const [photo, setPhoto] = useState<PickedPhoto | undefined>(
    editing?.photos[0] && {
      file: editing.photos[0].file,
      fileId: editing.photos[0].fileId,
    },
  );
  const form = useForm<CarWashFormValues>({
    resolver: zodResolver(
      carWashFormSchema(manilaToday, office, captureDay ?? wash?.washDate),
    ),
    defaultValues: {
      vehicleId: initialVehicle?.id ?? '',
      driverId: wash?.driver.id ?? '',
      washDate: captureDay ?? wash?.washDate ?? today,
      location: queued?.location ?? wash?.location ?? '',
      notes: queued?.notes ?? wash?.notes ?? '',
      photoFileId: editing ? crypto.randomUUID() : (wash?.photo.id ?? ''),
    },
  });
  const { isSubmitting, isDirty, errors, dirtyFields } = form.formState;
  const vehicles = useWashVehicles();
  const canQueue = !office && !!userId && !!photo;
  const drivers = useQuery({
    queryKey: ['drivers', 'wash-options', 'active'],
    queryFn: ({ signal }) =>
      loadWashOptions((page) =>
        listDrivers(`isActive=true&pageSize=100&page=${page}`, signal),
      ),
    enabled: office,
    retry: false,
  });
  const vehicleOptions = withCurrent(
    (vehicles.data ?? []).map((vehicle) => ({
      value: vehicle.id,
      label: washVehicleLabel(vehicle),
    })),
    initialVehicle
      ? { value: initialVehicle.id, label: washVehicleLabel(initialVehicle) }
      : undefined,
  );
  const driverOptions = withCurrent(
    (drivers.data ?? []).map((driver) => ({
      value: driver.id,
      label: driverName(driver),
    })),
    wash ? { value: wash.driver.id, label: wash.driver.name } : undefined,
  );

  /** AC-42.1: the same checks ran; the wash and its photo wait on the phone. */
  async function queueWash(
    values: CarWashFormValues,
    capturedAt: string,
  ): Promise<void> {
    if (!userId || !photo) throw new Error('Only a driver can queue.');
    const vehicle =
      vehicles.data?.find(
        ({ id: vehicleId }) => vehicleId === values.vehicleId,
      ) ?? initialVehicle;
    if (!vehicle) throw new Error('The chosen vehicle is not in the list.');
    const body: WashBody = {
      vehicleId: values.vehicleId,
      washDate: manilaToday(new Date(capturedAt)),
      location: values.location,
      notes: values.notes || null,
    };
    await queueEntry(
      userId,
      {
        kind: 'CAR_WASH',
        payload: { ...body },
        photos: [toOutboxPhoto('photoFileId', 'CAR_WASH_PHOTO', photo)],
        summary: { vehicle, odometerIn: null },
        idempotencyKey,
        confirmWarnings: [],
        checklistId: null,
        startLocalId: null,
      },
      editing,
      capturedAt,
    );
    setIsSaved(true);
    toast.success(QUEUED_MESSAGE);
    router.push(editing ? '/m/outbox' : '/m');
  }

  async function submit(values: CarWashFormValues): Promise<void> {
    if (isUploading || editBlock) return;
    try {
      if (canQueue && (editing || (await shouldQueue(userId, [photo])))) {
        await queueWash(
          values,
          editing?.capturedAt ?? new Date().toISOString(),
        );
        return;
      }
      const attemptedAt = new Date().toISOString();
      try {
        await saveOnline(values);
      } catch (error) {
        if (!canQueue || !isUncertainSave(error)) throw error;
        await queueWash(values, attemptedAt);
      }
    } catch (error) {
      showSaveError(error);
    }
  }

  async function saveOnline(values: CarWashFormValues): Promise<void> {
    const { driverId, notes, ...fields } = values;
    const payload = {
      ...fields,
      notes: notes || null,
      ...(office ? { driverId } : {}),
    };
    const json = wash
      ? Object.fromEntries(
          Object.entries(payload).filter(
            ([key]) => dirtyFields[key as keyof CarWashFormValues],
          ),
        )
      : payload;
    if (wash && !Object.keys(json).length) {
      onCancel();
      return;
    }
    const saved = await getBrowserApi().request<CarWash>(
      wash ? carWashUrl(wash.id) : carWashesPath,
      {
        method: wash ? 'PATCH' : 'POST',
        csrfToken,
        headers: wash ? undefined : { 'Idempotency-Key': idempotencyKey },
        json,
      },
    );
    queryClient.setQueryData(carWashKeys.detail(saved.id), saved);
    void queryClient.invalidateQueries({ queryKey: carWashKeys.lists });
    setIsSaved(true);
    toast.success(wash ? 'Car wash saved' : 'Car wash recorded');
    onSaved(saved);
  }

  function showSaveError(error: unknown): void {
    if (needsSignIn(error)) {
      setSignInNeeded(true);
      // Signing in again as someone else must say so, or the prompt looks already done.
      if (error instanceof ApiError && error.code === 'CSRF_TOKEN_INVALID')
        toast.error(error.message);
      return;
    }
    if (error instanceof OutboxDraftError) {
      toast.error(error.message);
      return;
    }
    const field =
      error instanceof ApiError ? BUSINESS_FIELDS[error.code] : undefined;
    if (field && error instanceof ApiError) {
      form.setError(field, { type: 'server', message: error.message });
    } else {
      showFormError(error, FIELDS, form.setError);
    }
  }

  const fields = (
    <div className="grid gap-6">
      {editBlock && (
        <OutboxDraftNotice message={editBlock} photo={photo?.file} />
      )}
      {signInNeeded && <SignInToSave />}
      <FormSection
        title="Wash details"
        data-tour={office ? 'car-wash-details' : undefined}
      >
        <div className="grid gap-4">
          <Controller
            control={form.control}
            name="vehicleId"
            render={({ field, fieldState }) => (
              <Combobox
                label="Vehicle"
                options={vehicleOptions}
                value={field.value}
                onChange={field.onChange}
                disabled={
                  isSubmitting || (vehicles.isPending && !vehicleOptions.length)
                }
                error={fieldState.error?.message}
              />
            )}
          />
          {office && (
            <Controller
              control={form.control}
              name="driverId"
              render={({ field, fieldState }) => (
                <Combobox
                  label="Driver"
                  options={driverOptions}
                  value={field.value}
                  onChange={field.onChange}
                  disabled={
                    isSubmitting || (drivers.isPending && !driverOptions.length)
                  }
                  error={fieldState.error?.message}
                />
              )}
            />
          )}
          {(vehicles.isError || (office && drivers.isError)) && (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-2 text-sm"
            >
              Could not load all vehicle or driver choices.
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => {
                  if (vehicles.isError) void vehicles.refetch();
                  if (office && drivers.isError) void drivers.refetch();
                }}
              >
                Try again
              </Button>
            </div>
          )}
          {captureDay ? (
            <div>
              <p className="text-sm text-muted-foreground">
                Captured wash date (Manila)
              </p>
              <p>{formatManilaDate(captureDay)}</p>
            </div>
          ) : (
            <Controller
              control={form.control}
              name="washDate"
              render={({ field, fieldState }) => (
                <DatePicker
                  label="Wash date"
                  ref={field.ref}
                  value={field.value}
                  onChange={(day) => field.onChange(day ?? '')}
                  min={EARLIEST_WORK_DAY}
                  max={today}
                  disabled={isSubmitting || !!editBlock}
                  error={fieldState.error?.message}
                />
              )}
            />
          )}
          <FormField
            id={locationId}
            label="Location"
            error={errors.location?.message}
          >
            <Input
              id={locationId}
              maxLength={100}
              disabled={isSubmitting}
              aria-invalid={!!errors.location}
              aria-describedby={describedBy(locationId, {
                error: errors.location?.message,
              })}
              {...form.register('location')}
            />
          </FormField>
        </div>
      </FormSection>
      <FormSection
        title="Photo"
        data-tour={office ? 'car-wash-photo' : undefined}
      >
        <Controller
          control={form.control}
          name="photoFileId"
          render={({ field, fieldState }) => (
            <div className="space-y-2">
              {wash && field.value === wash.photo.id && (
                <CarWashPhoto photo={wash.photo} hasTutorial={office} />
              )}
              <CameraField
                category="CAR_WASH_PHOTO"
                label="Wash photo"
                csrfToken={csrfToken}
                value={field.value}
                onChange={(photoId) => field.onChange(photoId ?? '')}
                onFile={
                  !office && userId
                    ? (picked) => setPhoto(picked ?? undefined)
                    : undefined
                }
                isOnPhone={!!photo && !photo.fileId}
                onPendingChange={setIsUploading}
                disabled={isSubmitting || !!editBlock}
                error={fieldState.error?.message}
              />
            </div>
          )}
        />
      </FormSection>
      <FormSection title="Additional notes">
        <FormField
          id={notesId}
          label="Notes"
          optional
          error={errors.notes?.message}
        >
          <Textarea
            id={notesId}
            maxLength={2000}
            disabled={isSubmitting}
            aria-invalid={!!errors.notes}
            aria-describedby={describedBy(notesId, {
              error: errors.notes?.message,
            })}
            {...form.register('notes')}
          />
        </FormField>
      </FormSection>
    </div>
  );
  const actions = (
    <>
      <CancelButton
        className={office ? undefined : 'h-12'}
        onClick={onCancel}
        disabled={isSubmitting}
      />
      <Button
        type="submit"
        className={office ? undefined : 'h-12 flex-1'}
        disabled={isUploading || !!editBlock}
        isPending={isSubmitting}
        // On the button, not the full-width bar, so the outline stays on screen.
        data-tour={office ? 'car-wash-save' : 'wash-actions'}
      >
        {wash ? 'Save changes' : 'Record car wash'}
      </Button>
    </>
  );
  return (
    <form
      noValidate
      onSubmit={(event) => void form.handleSubmit(submit)(event)}
      className={
        office
          ? 'flex min-h-0 flex-1 flex-col'
          : 'flex h-full min-h-0 flex-1 flex-col'
      }
    >
      {office ? (
        <>
          <DialogBody>{fields}</DialogBody>
          <DialogFooter>{actions}</DialogFooter>
        </>
      ) : (
        <>
          <div
            className="min-h-0 flex-1 overflow-y-auto pb-4"
            data-tour="wash-fields"
          >
            {fields}
          </div>
          <div className="-mx-4 flex shrink-0 gap-3 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {actions}
          </div>
        </>
      )}
      <UnsavedChanges when={isDirty && !isSaved} />
    </form>
  );
}
