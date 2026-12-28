'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, Trash2, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { JSX } from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import type { FieldPath, UseFormReturn } from 'react-hook-form';
import { toast } from 'sonner';
import {
  CancelButton,
  UnsavedChanges,
} from '@/components/forms/unsaved-changes';
import { Combobox } from '@/components/forms/combobox';
import { DecimalInput } from '@/components/forms/decimal-input';
import {
  ConfirmWarningsDialog,
  useWarningConfirmation,
} from '@/components/forms/confirm-warnings-dialog';
import { CameraField } from '@/components/forms/file-upload-field';
import { showFormError } from '@/components/forms/form-errors';
import { FormField, FormSection } from '@/components/forms/form-field';
import { useIdempotencyKey } from '@/components/forms/use-idempotency-key';
import { PlateChip } from '@/components/plate-chip';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DialogBody, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState, TitledState } from '@/components/page-states';
import { useDriverUserId } from '@/features/outbox/driver-user';
import {
  OutboxDraftNotice,
  SignInToSave,
} from '@/features/outbox/outbox-draft-notice';
import { OutboxDraftError } from '@/features/outbox/outbox-recovery';
import { findOpenTrip } from '@/features/outbox/open-trip';
import type { QueuedEntry } from '@/features/outbox/outbox-store';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import {
  QUEUED_MESSAGE,
  queueEntry,
  shouldQueue,
  toOutboxPhoto,
} from '@/features/outbox/queue-entry';
import type { PickedPhoto } from '@/features/outbox/queue-entry';
import { isUncertainSave, needsSignIn } from '@/features/outbox/send-outbox';
import { useOutboxDraft, useOutboxEntries } from '@/features/outbox/use-outbox';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import {
  EARLIEST_WORK_DAY,
  formatManilaDateTime,
  formatOdometer,
  manilaDateTimeOccurrences,
  manilaOffsetName,
  toManilaDateTimeInput,
} from '@/lib/formatters';
import {
  checklistUrl,
  inspectionItems,
  resultLabels,
  tripKeys,
  tripUrl,
} from './api';
import type {
  InspectionResult,
  NewTripContext,
  Trip,
  VehicleChoice,
  VehicleRef,
} from './api';
import { InspectionStep } from './inspection-field';
import { useSiteAreas, useTripContext } from './offline-context';
import { MAX_TOOLS, tripFormSchema, tripSteps } from './schemas';
import { TripDistance } from './trip-distance';
import type { TripFormValues } from './schemas';
import { TripStartedAtField } from './trip-started-at-field';

type Form = UseFormReturn<TripFormValues>;
type Field = FieldPath<TripFormValues>;
const FIELDS = [
  ...tripSteps.flatMap(({ fields }) => fields),
  // Office corrections only; not in a driver step.
  'odometerOut',
  'odometerOutPhotoId',
] as const;
const NEW_TOOL = {
  name: '',
  quantity: '1',
  condition: 'GOOD',
  notes: '',
} as const;

function defaults(trip?: Trip, vehicle?: VehicleChoice | null): TripFormValues {
  const start = trip ? new Date(trip.startedAt) : new Date();
  return {
    vehicleId: trip?.vehicle.id ?? vehicle?.id ?? '',
    startedAt: toManilaDateTimeInput(start),
    startOffset: trip ? manilaOffsetName(start) : '',
    originSiteId: trip?.origin.id ?? '',
    destinationSiteId: trip?.destination.id ?? '',
    odometerIn: trip?.odometerIn ?? '',
    odometerInPhotoId: trip?.odometerInPhoto.id ?? '',
    inspection: trip?.inspection ?? ({} as TripFormValues['inspection']),
    tools:
      trip?.tools.map((tool) => ({
        name: tool.name,
        quantity: String(tool.quantity),
        condition: tool.condition,
        notes: tool.notes ?? '',
      })) ?? [],
    remarks: trip?.remarks ?? '',
    comments: trip?.comments ?? '',
    odometerOut: trip?.odometerOut ?? '',
    odometerOutPhotoId: trip?.odometerOutPhoto?.id ?? '',
  };
}

function resolveStart(
  values: TripFormValues,
  original?: string,
): string | undefined {
  if (original) {
    const date = new Date(original);
    if (
      values.startedAt === toManilaDateTimeInput(date) &&
      values.startOffset === manilaOffsetName(date)
    ) {
      return original;
    }
  }
  const occurrences = manilaDateTimeOccurrences(values.startedAt);
  return occurrences.length === 1
    ? occurrences[0].instant
    : occurrences.find(({ offset }) => offset === values.startOffset)?.instant;
}

function toBody(values: TripFormValues, original?: string) {
  return {
    vehicleId: values.vehicleId,
    startedAt: resolveStart(values, original),
    originSiteId: values.originSiteId,
    destinationSiteId: values.destinationSiteId,
    odometerIn: values.odometerIn,
    odometerInPhotoId: values.odometerInPhotoId,
    inspection: values.inspection,
    tools: values.tools.map((tool) => ({
      name: tool.name,
      quantity: Number(tool.quantity),
      condition: tool.condition,
      notes: tool.notes || null,
    })),
    remarks: values.remarks,
    comments: values.comments || null,
  };
}

/** The new trip's odometer photo, kept so the trip can wait in the outbox. */
interface KeptPhoto {
  value: PickedPhoto | undefined;
  onChange: (photo: PickedPhoto | undefined) => void;
}

type StartTripBody = Omit<ReturnType<typeof toBody>, 'odometerInPhotoId'>;

/** A queued start trip back in the form, for edit and resend (AC-43.1). */
function entryDefaults(
  entry: QueuedEntry,
  photoId: string,
  assigned?: VehicleChoice | null,
): TripFormValues {
  // The outbox holds the body this form wrote when it queued the entry.
  const body = entry.payload as unknown as StartTripBody;
  return {
    vehicleId: assigned?.id ?? body.vehicleId,
    startedAt: toManilaDateTimeInput(new Date(entry.capturedAt)),
    startOffset: manilaOffsetName(new Date(entry.capturedAt)),
    originSiteId: body.originSiteId,
    destinationSiteId: body.destinationSiteId,
    odometerIn: body.odometerIn,
    odometerInPhotoId: photoId,
    inspection: body.inspection,
    tools: body.tools.map((tool) => ({
      name: tool.name,
      quantity: String(tool.quantity),
      condition: tool.condition,
      notes: tool.notes ?? '',
    })),
    remarks: body.remarks,
    comments: body.comments ?? '',
    odometerOut: '',
    odometerOutPhotoId: '',
  };
}

/** A correction sends only what changed; the vehicle and driver stay (AC-30.1). */
function changedBody(
  values: TripFormValues,
  dirty: Partial<Record<keyof TripFormValues, unknown>>,
  originalStart: string,
) {
  const body = {
    ...toBody(values, originalStart),
    odometerOut: values.odometerOut || undefined,
    odometerOutPhotoId: values.odometerOutPhotoId || undefined,
  };
  return Object.fromEntries(
    Object.entries(body).filter(
      ([key, value]) =>
        key !== 'vehicleId' &&
        value !== undefined &&
        (key === 'startedAt'
          ? Date.parse(String(value)) !== Date.parse(originalStart)
          : dirty[key as keyof TripFormValues]),
    ),
  );
}

/**
 * §4.11: the six-step trip checklist for a new trip, or for correcting an
 * Open one. A new trip keeps one Idempotency-Key for the life of the form,
 * so Retry after a network error never files it twice. Office roles correct
 * a checklist with every field on one page in a Dialog (`onDone`, `onCancel`).
 */
export function TripForm({
  csrfToken,
  trip,
  onDone,
  onCancel,
}: {
  csrfToken: string;
  trip?: Trip;
  onDone?: (saved: Trip) => void;
  onCancel?: () => void;
}): JSX.Element {
  if (!trip) return <NewTripForm csrfToken={csrfToken} />;
  return (
    <TripSteps
      csrfToken={csrfToken}
      trip={trip}
      onDone={onDone}
      onCancel={onCancel}
    />
  );
}

const PROGRESS_STEP = {
  target: 'trip-progress',
  title: 'Follow the six steps',
  body: 'Vehicle and trip, odometer in, inspection, tools, remarks, then review. The bar shows how far you are.',
};
/** Office corrections show the odometer readings before the other trip fields. */
const OFFICE_TRIP_SECTIONS = [
  { step: 0, tour: 'checklist-fix-trip' },
  { step: 2, tour: 'checklist-fix-inspection' },
  { step: 3 },
  { step: 4 },
];

const NEW_TRIP_TUTORIAL = [
  {
    target: 'trip-cancel',
    title: 'Leave without filing',
    body: 'Nothing is filed until you save on the last step. Back to Outbox shows here instead when you fix a waiting entry.',
  },
  PROGRESS_STEP,
  {
    target: 'trip-step',
    title: 'Answer this step',
    body: 'Fill in what this step asks. The odometer step needs a photo of the odometer. Your answers stay when you go back.',
  },
  {
    target: 'trip-actions',
    title: 'Continue, then save the trip',
    body: 'Continue checks this step first. Save trip on the last step starts the trip. With no signal, it waits in the Outbox.',
  },
];
export const EDIT_TRIP_TUTORIAL = [
  PROGRESS_STEP,
  {
    target: 'trip-step',
    title: 'Correct an answer',
    body: 'The vehicle stays the same. You can correct an odometer reading without a new photo.',
  },
  {
    target: 'trip-actions',
    title: 'Save your changes',
    body: 'Continue to the last step, then tap Save changes. The trip stays open.',
  },
];

/**
 * `/m/trips/new`, and `?entry={localId}` to edit a queued start (AC-43.1). The
 * context comes from the saved copy offline (AC-42.6), and a trip that's open on
 * the server or waiting in the outbox blocks a new one.
 */
function NewTripForm({ csrfToken }: { csrfToken: string }): JSX.Element {
  useTutorial({
    id: 'page:trip-new',
    label: 'This page',
    steps: NEW_TRIP_TUTORIAL,
  });
  const context = useTripContext();
  const outbox = useOutboxEntries();
  const entryId = useSearchParams().get('entry');
  const { entry: editing, blocked } = useOutboxDraft(
    outbox.entries,
    entryId,
    'START_TRIP',
  );
  if (context.isPending || outbox.isPending)
    return (
      <TitledState title="New trip">
        <Skeleton className="h-96 w-full rounded-xl" />
      </TitledState>
    );
  if (context.isLoadingError)
    return (
      <TitledState title="New trip">
        <Alert variant="destructive">
          <AlertDescription>
            The trip form couldn&apos;t load. Check your connection and try
            again.
          </AlertDescription>
        </Alert>
      </TitledState>
    );
  if (entryId && !editing)
    return (
      <TitledState title="New trip">
        <EmptyState title="This entry is no longer in the Outbox" />
      </TitledState>
    );
  const open = findOpenTrip(context.data.openChecklist, outbox.entries);
  if (open && !editing)
    return (
      <TitledState title="New trip">
        <OpenTripAlert
          href={open.source === 'outbox' ? '/m/outbox' : tripUrl(open.id)}
          linkLabel={open.source === 'outbox' ? 'Open the Outbox' : undefined}
          message={`Your trip on ${open.vehicle.plateNumber} is still open. End it before starting another.`}
        />
      </TitledState>
    );
  return (
    <TripSteps
      key={editing?.localId}
      csrfToken={csrfToken}
      vehicles={context.data}
      editing={editing}
      blocked={blocked}
    />
  );
}

function OpenTripAlert({
  href,
  linkLabel = 'Open that trip',
  message,
}: {
  href: string;
  linkLabel?: string;
  message: string;
}) {
  return (
    <Alert>
      <TriangleAlert aria-hidden />
      <AlertTitle>{message}</AlertTitle>
      <AlertDescription>
        <Link className="font-medium underline" href={href}>
          {linkLabel}
        </Link>
      </AlertDescription>
    </Alert>
  );
}

function vehicleRefOf(
  id: string,
  choices: VehicleChoice[],
  fallback?: VehicleRef,
): VehicleRef {
  const choice = choices.find((vehicle) => vehicle.id === id) ?? fallback;
  if (!choice) throw new Error('The chosen vehicle is not in the list.');
  const { plateNumber, brand, model } = choice;
  return { id, plateNumber, brand, model };
}

function manualTripStartSchema(trip?: Trip) {
  return tripFormSchema.superRefine((values, context) => {
    const start = resolveStart(values, trip?.startedAt);
    if (start && start === trip?.startedAt) return;
    const issue = (message: string) =>
      context.addIssue({
        code: 'custom',
        path: ['startedAt'],
        message,
      });
    if (!start) {
      issue(
        manilaDateTimeOccurrences(values.startedAt).length > 1
          ? 'Choose the UTC offset for this repeated time.'
          : 'Enter a valid date and time in Manila.',
      );
    } else if (Date.parse(start) > Date.now()) {
      issue('Choose a trip start at or before the current time.');
    } else if (values.startedAt < EARLIEST_WORK_DAY) {
      issue('Choose a date on or after 1 January 2000.');
    } else if (
      trip?.completedAt &&
      Date.parse(start) > Date.parse(trip.completedAt)
    ) {
      issue('Choose a start at or before the recorded completion.');
    }
  });
}

function TripSteps({
  csrfToken,
  trip,
  vehicles,
  editing,
  blocked,
  onDone,
  onCancel,
}: {
  csrfToken: string;
  trip?: Trip;
  vehicles?: Pick<NewTripContext, 'assignedVehicle' | 'availableVehicles'>;
  /** A queued start trip being edited from Needs attention. */
  editing?: QueuedEntry;
  blocked?: string;
  onDone?: (saved: Trip) => void;
  onCancel?: () => void;
}): JSX.Element {
  const isOffice = !!onDone;
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = useDriverUserId();
  const idempotencyKey = useIdempotencyKey();
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(0);
  const [failure, setFailure] = useState<'network' | string | null>(null);
  const [openTrip, setOpenTrip] = useState<{
    id: string;
    message: string;
  } | null>(null);
  const [signInNeeded, setSignInNeeded] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [photo, setPhoto] = useState<PickedPhoto | undefined>(
    editing?.photos[0] && {
      file: editing.photos[0].file,
      fileId: editing.photos[0].fileId,
    },
  );
  const form = useForm<TripFormValues>({
    resolver: zodResolver(
      editing ? tripFormSchema : manualTripStartSchema(trip),
    ),
    defaultValues: editing
      ? entryDefaults(editing, crypto.randomUUID(), vehicles?.assignedVehicle)
      : defaults(trip, vehicles?.assignedVehicle),
  });
  const vehicleId = useWatch({ control: form.control, name: 'vehicleId' });
  const choices = vehicles
    ? [vehicles.assignedVehicle, ...vehicles.availableVehicles].filter(
        (choice): choice is VehicleChoice => !!choice,
      )
    : [];
  const lastOut = choices.find(({ id }) => id === vehicleId)?.lastOdometerOut;
  const isLast = step === tripSteps.length - 1;

  useEffect(() => {
    if (!isOffice) heading.current?.focus();
  }, [step, isOffice]);

  /** AC-42.1: the same checks ran; the entry and its photo wait on the phone. */
  async function queueStart(
    values: TripFormValues,
    capturedAt: string,
  ): Promise<void> {
    if (!userId || !photo) throw new Error('Only a driver can queue a trip.');
    // The photo id is added at send time, once the photo is uploaded.
    const payload = Object.fromEntries(
      Object.entries(toBody(values, editing?.capturedAt)).filter(
        ([key]) => key !== 'odometerInPhotoId',
      ),
    );
    await queueEntry(
      userId,
      {
        kind: 'START_TRIP',
        payload,
        photos: [toOutboxPhoto('odometerInPhotoId', 'ODOMETER_PHOTO', photo)],
        summary: {
          vehicle: vehicleRefOf(
            values.vehicleId,
            choices,
            editing?.summary.vehicle,
          ),
          odometerIn: values.odometerIn,
        },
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

  async function save({
    confirmWarnings,
    ...values
  }: TripFormValues & { confirmWarnings?: string[] }): Promise<void> {
    setFailure(null);
    setOpenTrip(null);
    const canQueue = !trip && !!userId && !!photo;
    if (blocked) return;
    if (canQueue && (editing || (await shouldQueue(userId, [photo])))) {
      await queueStart(values, editing?.capturedAt ?? new Date().toISOString());
      return;
    }
    const attemptedAt = new Date().toISOString();
    try {
      await saveOnline(values, confirmWarnings);
    } catch (error) {
      if (!canQueue || !isUncertainSave(error)) throw error;
      // Lost signal mid-save: the same Idempotency-Key and photo id go in the outbox.
      await queueStart(values, attemptedAt);
    }
  }

  async function saveOnline(
    values: TripFormValues,
    confirmWarnings?: string[],
  ): Promise<void> {
    const saved = await getBrowserApi().request<Trip>(
      trip ? checklistUrl(trip.id) : '/checklists',
      trip
        ? {
            method: 'PATCH',
            csrfToken,
            json: {
              ...changedBody(
                values,
                form.formState.dirtyFields,
                trip.startedAt,
              ),
              ...(confirmWarnings && { confirmWarnings }),
            },
          }
        : {
            method: 'POST',
            csrfToken,
            json: toBody(values),
            headers: { 'Idempotency-Key': idempotencyKey },
          },
    );
    void queryClient.invalidateQueries({ queryKey: tripKeys.all });
    setIsSaved(true);
    toast.success(trip ? 'Trip saved' : 'Trip started');
    if (onDone) onDone(saved);
    else router.push(trip ? tripUrl(saved.id) : '/m');
  }

  // AC-28.3: a corrected reading can make the trip over 1,000 km.
  const confirmation = useWarningConfirmation<TripFormValues>(save);

  async function submit(values: TripFormValues): Promise<void> {
    try {
      await confirmation.submit(values);
    } catch (error) {
      handleSaveError(error);
    }
  }

  function handleSaveError(error: unknown): void {
    if (needsSignIn(error)) {
      setSignInNeeded(true);
      // Signing in again as someone else must say so, or the prompt looks already done.
      if (error instanceof ApiError && error.code === 'CSRF_TOKEN_INVALID')
        toast.error(error.message);
      return;
    }
    if (error instanceof OutboxDraftError) {
      setFailure(error.message);
      return;
    }
    if (!(error instanceof ApiError)) {
      setFailure('network');
      return;
    }
    // Without an id the open trip is another driver's, so only the API's message shows.
    const openId = error.details.find(
      ({ field }) => field === 'openChecklistId',
    )?.message;
    if (error.code === 'CHECKLIST_OPEN_EXISTS' && openId) {
      setOpenTrip({ id: openId, message: error.message });
      return;
    }
    if (
      error.code === 'ODOMETER_BELOW_PREVIOUS' &&
      !error.details.some(({ field }) => field === 'startedAt')
    ) {
      setStep(1);
      form.setError('odometerIn', { message: error.message });
      return;
    }
    const field = error.details
      .map((detail) => detail.field)
      .find((name): name is Field => FIELDS.some((known) => known === name));
    if (!field) {
      setFailure(error.message);
      return;
    }
    setStep(stepOf(field));
    showFormError(error, FIELDS, form.setError);
  }

  async function goNext(): Promise<void> {
    const isValid = await form.trigger([...tripSteps[step].fields], {
      shouldFocus: true,
    });
    if (!isValid) return;
    if (
      step === 1 &&
      lastOut &&
      isBelow(form.getValues('odometerIn'), lastOut)
    ) {
      form.setError('odometerIn', {
        message: `The last odometer out is ${formatOdometer(lastOut)}.`,
      });
      return;
    }
    setStep(step + 1);
  }

  const alerts = (
    <>
      {openTrip && (
        <OpenTripAlert href={tripUrl(openTrip.id)} message={openTrip.message} />
      )}
      {failure && (
        <Alert variant="destructive">
          <AlertTitle>
            {failure === 'network'
              ? "Couldn't save the trip. Your answers are kept."
              : failure}
          </AlertTitle>
          {failure === 'network' && (
            <AlertDescription>
              Check your connection, then tap Retry.
            </AlertDescription>
          )}
        </Alert>
      )}
      <ConfirmWarningsDialog
        warnings={confirmation.confirmation?.warnings ?? null}
        onConfirm={confirmation.confirm}
        onCancel={confirmation.cancel}
        onError={(error) => {
          confirmation.cancel();
          handleSaveError(error);
        }}
      />
      <UnsavedChanges when={form.formState.isDirty && !isSaved} />
    </>
  );

  if (isOffice && trip)
    return (
      <form
        noValidate
        onSubmit={(event) => void form.handleSubmit(submit)(event)}
        className="flex min-h-0 flex-1 flex-col"
      >
        <DialogBody className="gap-8">
          {alerts}
          <section className="space-y-4" data-tour="checklist-fix-odometer">
            <h3 className="text-base font-semibold">Odometer readings</h3>
            <OdometerStep
              form={form}
              csrfToken={csrfToken}
              isEdit
              photoLabel="Photo of the odometer in"
            />
            {trip.status === 'COMPLETED' && (
              <div className="border-t pt-4">
                <OdometerOutFields form={form} csrfToken={csrfToken} />
              </div>
            )}
          </section>
          {OFFICE_TRIP_SECTIONS.map(({ step, tour }) => (
            <section key={step} className="space-y-4" data-tour={tour}>
              <h3 className="text-base font-semibold">
                {tripSteps[step].title}
              </h3>
              <StepBody
                step={step}
                form={form}
                csrfToken={csrfToken}
                trip={trip}
                choices={choices}
                lockedVehicle={trip.vehicle}
                lastOut={lastOut}
              />
            </section>
          ))}
        </DialogBody>
        <DialogFooter>
          <CancelButton
            disabled={form.formState.isSubmitting}
            onClick={() => onCancel?.()}
          />
          <Button
            type="submit"
            isPending={form.formState.isSubmitting}
            data-tour="checklist-fix-save"
          >
            Save changes
          </Button>
        </DialogFooter>
      </form>
    );

  return (
    <form
      noValidate
      onSubmit={(event) =>
        void form.handleSubmit(submit, (errors) => {
          if (errors.startedAt) setStep(0);
        })(event)
      }
      className="flex min-h-[calc(100svh-5rem)] flex-col"
    >
      <div className="flex-1 space-y-6">
        {!trip && (
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="-ml-2"
            data-tour="trip-cancel"
          >
            <Link href={editing ? '/m/outbox' : '/m'}>
              <ArrowLeft aria-hidden />{' '}
              {editing ? 'Back to Outbox' : 'Cancel trip'}
            </Link>
          </Button>
        )}
        <StepHeader step={step} headingRef={heading} />
        {signInNeeded && <SignInToSave />}
        {blocked && <OutboxDraftNotice message={blocked} photo={photo?.file} />}
        {alerts}
        <div data-tour={step === 0 ? undefined : 'trip-step'}>
          <StepBody
            step={step}
            form={form}
            csrfToken={csrfToken}
            trip={trip}
            choices={choices}
            lockedVehicle={trip?.vehicle ?? vehicles?.assignedVehicle ?? null}
            lastOut={lastOut}
            capturedAt={editing?.capturedAt}
            blocked={!!blocked}
            photo={
              !trip && userId ? { value: photo, onChange: setPhoto } : undefined
            }
          />
        </div>
      </div>
      <ActionBar
        step={step}
        isLast={isLast}
        isSubmitting={form.formState.isSubmitting}
        hasFailed={failure === 'network'}
        isEdit={!!trip}
        onBack={() => setStep(step - 1)}
        onNext={() => void goNext()}
        blocked={!!blocked}
      />
    </form>
  );
}

function OdometerOutFields({
  form,
  csrfToken,
}: {
  form: Form;
  csrfToken: string;
}) {
  const [odometerIn, odometerOut] = useWatch({
    control: form.control,
    name: ['odometerIn', 'odometerOut'],
  });
  return (
    <div className="space-y-5">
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
            hint="The photo stays unless you take a new one."
          />
        )}
      />
      <TripDistance odometerIn={odometerIn} odometerOut={odometerOut} />
      <Controller
        name="odometerOutPhotoId"
        control={form.control}
        render={({ field, fieldState }) => (
          <CameraField
            category="ODOMETER_PHOTO"
            label="Photo of the odometer out"
            csrfToken={csrfToken}
            value={field.value || null}
            onChange={(id) => field.onChange(id ?? '', { shouldDirty: true })}
            error={fieldState.error?.message}
          />
        )}
      />
    </div>
  );
}

function isBelow(reading: string, last: string): boolean {
  return Number(reading) < Number(last);
}

function stepOf(field: Field): number {
  const root = field.split('.')[0];
  return Math.max(
    0,
    tripSteps.findIndex(({ fields }) =>
      fields.some((name: string) => name === root),
    ),
  );
}

function StepHeader({
  step,
  headingRef,
}: {
  step: number;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <div className="space-y-3" data-tour="trip-progress">
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="text-xl font-semibold tracking-tight outline-none"
      >
        Step {step + 1} of {tripSteps.length} · {tripSteps[step].title}
      </h1>
      <Progress
        aria-label="Trip form progress"
        value={((step + 1) / tripSteps.length) * 100}
      />
    </div>
  );
}

function ActionBar({
  step,
  isLast,
  isSubmitting,
  hasFailed,
  isEdit,
  onBack,
  onNext,
  blocked = false,
}: {
  step: number;
  isLast: boolean;
  isSubmitting: boolean;
  hasFailed: boolean;
  isEdit: boolean;
  onBack: () => void;
  onNext: () => void;
  blocked?: boolean;
}) {
  const saveLabel = hasFailed ? 'Retry' : isEdit ? 'Save changes' : 'Save trip';
  return (
    <div className="sticky bottom-0 -mx-4 mt-6 flex gap-3 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {step > 0 && (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-12 flex-[1]"
          disabled={isSubmitting}
          onClick={onBack}
        >
          Back
        </Button>
      )}
      {/* Separate keys: reusing one button would turn the Continue click into a submit. */}
      {isLast ? (
        <Button
          key="save"
          type="submit"
          // On the button, not the full-width bar, so the outline stays on screen.
          data-tour="trip-actions"
          size="lg"
          className={step > 0 ? 'h-12 flex-[4]' : 'h-12 flex-1'}
          isPending={isSubmitting}
          disabled={blocked}
        >
          {saveLabel}
        </Button>
      ) : (
        <Button
          key="continue"
          data-tour="trip-actions"
          type="button"
          size="lg"
          className={step > 0 ? 'h-12 flex-[4]' : 'h-12 flex-1'}
          onClick={onNext}
        >
          Continue
        </Button>
      )}
    </div>
  );
}

function StepBody({
  step,
  form,
  csrfToken,
  trip,
  choices,
  lockedVehicle,
  lastOut,
  photo,
  capturedAt,
  blocked,
}: {
  step: number;
  form: Form;
  csrfToken: string;
  trip?: Trip;
  choices: VehicleChoice[];
  lockedVehicle: { plateNumber: string; brand: string; model: string } | null;
  lastOut?: string | null;
  photo?: KeptPhoto;
  capturedAt?: string;
  blocked?: boolean;
}): JSX.Element {
  if (step === 0)
    return (
      <VehicleStep
        form={form}
        choices={choices}
        locked={lockedVehicle}
        capturedAt={capturedAt}
      />
    );
  if (step === 1)
    return (
      <OdometerStep
        form={form}
        csrfToken={csrfToken}
        lastOut={lastOut}
        isEdit={!!trip}
        photo={photo}
        blocked={blocked}
      />
    );
  if (step === 2) return <InspectionAnswers form={form} />;
  if (step === 3) return <ToolsStep form={form} />;
  if (step === 4) return <RemarksStep form={form} />;
  return <ReviewStep form={form} capturedAt={capturedAt} />;
}

function useSiteOptions() {
  const sites = useSiteAreas();
  return {
    isPending: sites.isPending,
    isMissing: sites.isLoadingError,
    reload: () => void sites.refetch(),
    options: (sites.data ?? []).map(({ id, name }) => ({
      value: id,
      label: name,
    })),
  };
}

function VehicleStep({
  form,
  choices,
  locked,
  capturedAt,
}: {
  form: Form;
  choices: VehicleChoice[];
  locked: { plateNumber: string; brand: string; model: string } | null;
  capturedAt?: string;
}) {
  const sites = useSiteOptions();
  const startOffset = useWatch({ control: form.control, name: 'startOffset' });
  return (
    <div className="space-y-5">
      {locked ? (
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">Vehicle</p>
          <PlateChip size="lg">{locked.plateNumber}</PlateChip>
          <p>
            {locked.brand} {locked.model}
          </p>
        </div>
      ) : (
        <Controller
          name="vehicleId"
          control={form.control}
          render={({ field, fieldState }) => (
            <Combobox
              label="Vehicle"
              options={choices.map((choice) => ({
                value: choice.id,
                label: `${choice.plateNumber} · ${choice.brand} ${choice.model}`,
              }))}
              value={field.value}
              onChange={field.onChange}
              error={fieldState.error?.message}
            />
          )}
        />
      )}
      {capturedAt ? (
        <FormSection title="Captured trip start (Manila time)">
          <p>{formatManilaDateTime(capturedAt)}</p>
        </FormSection>
      ) : (
        <Controller
          name="startedAt"
          control={form.control}
          render={({ field, fieldState }) => (
            <TripStartedAtField
              {...field}
              offset={startOffset}
              onOffsetChange={(offset) => form.setValue('startOffset', offset)}
              onChange={(value) => {
                form.setValue('startOffset', '');
                field.onChange(value);
              }}
              error={fieldState.error?.message}
            />
          )}
        />
      )}
      {sites.isMissing && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
          Origin and Destination couldn&apos;t load. Check your signal and try
          again.
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={sites.reload}
          >
            Try again
          </Button>
        </div>
      )}
      {(['originSiteId', 'destinationSiteId'] as const).map((name) => (
        <Controller
          key={name}
          name={name}
          control={form.control}
          render={({ field, fieldState }) => (
            <Combobox
              label={name === 'originSiteId' ? 'Origin' : 'Destination'}
              ref={field.ref}
              options={sites.options}
              value={field.value}
              onChange={field.onChange}
              disabled={sites.isPending || sites.isMissing}
              error={fieldState.error?.message}
            />
          )}
        />
      ))}
    </div>
  );
}

function OdometerStep({
  form,
  csrfToken,
  lastOut,
  isEdit,
  photo,
  photoLabel = 'Photo of the odometer',
  blocked,
}: {
  form: Form;
  csrfToken: string;
  lastOut?: string | null;
  isEdit: boolean;
  photo?: KeptPhoto;
  photoLabel?: string;
  blocked?: boolean;
}) {
  return (
    <div className="space-y-5">
      <Controller
        name="odometerIn"
        control={form.control}
        render={({ field, fieldState }) => (
          <DecimalInput
            label="Odometer in (km)"
            value={field.value}
            onChange={field.onChange}
            decimalPlaces={1}
            error={fieldState.error?.message}
            hint={
              lastOut
                ? `Last odometer out: ${formatOdometer(lastOut)}`
                : isEdit
                  ? 'The photo stays unless you take a new one.'
                  : undefined
            }
          />
        )}
      />
      <Controller
        name="odometerInPhotoId"
        control={form.control}
        render={({ field, fieldState }) => (
          <CameraField
            disabled={blocked}
            category="ODOMETER_PHOTO"
            label={photoLabel}
            csrfToken={csrfToken}
            value={field.value || null}
            onChange={(id) => field.onChange(id ?? '', { shouldDirty: true })}
            onFile={photo && ((picked) => photo.onChange(picked ?? undefined))}
            isOnPhone={!!photo?.value && !photo.value.fileId}
            error={fieldState.error?.message}
          />
        )}
      />
    </div>
  );
}

function InspectionAnswers({ form }: { form: Form }) {
  const inspection = useWatch({ control: form.control, name: 'inspection' });
  const errors = form.formState.errors.inspection ?? {};
  return (
    <InspectionStep
      value={inspection}
      errors={Object.fromEntries(
        inspectionItems.flatMap(({ key }) => {
          const message = errors[key]?.message;
          return message ? [[key, message]] : [];
        }),
      )}
      onChange={(item, result) =>
        form.setValue(`inspection.${item}`, result, {
          shouldDirty: true,
          shouldValidate: form.formState.isSubmitted,
        })
      }
    />
  );
}

function ToolsStep({ form }: { form: Form }) {
  const tools = useFieldArray({ control: form.control, name: 'tools' });
  const errors = form.formState.errors.tools;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        List the tools you&apos;re carrying, if any. Up to {MAX_TOOLS}.
      </p>
      {tools.fields.map((row, index) => (
        <fieldset
          key={row.id}
          className="space-y-3 rounded-xl border p-4"
          aria-label={`Tool ${index + 1}`}
        >
          <div className="flex items-center justify-between">
            <legend className="font-medium">Tool {index + 1}</legend>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-11"
              aria-label={`Remove tool ${index + 1}`}
              onClick={() => tools.remove(index)}
            >
              <Trash2 aria-hidden />
            </Button>
          </div>
          <FormField
            id={`tool-${index}-name`}
            label="Tool"
            error={errors?.[index]?.name?.message}
          >
            <Input
              id={`tool-${index}-name`}
              className="h-12 text-base"
              {...form.register(`tools.${index}.name`)}
            />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField
              id={`tool-${index}-quantity`}
              label="Quantity"
              error={errors?.[index]?.quantity?.message}
            >
              <Input
                id={`tool-${index}-quantity`}
                inputMode="numeric"
                className="h-12 text-base"
                {...form.register(`tools.${index}.quantity`)}
              />
            </FormField>
            <ToolCondition form={form} index={index} />
          </div>
          <FormField
            id={`tool-${index}-notes`}
            label="Notes"
            optional
            error={errors?.[index]?.notes?.message}
          >
            <Input
              id={`tool-${index}-notes`}
              className="h-12 text-base"
              {...form.register(`tools.${index}.notes`)}
            />
          </FormField>
        </fieldset>
      ))}
      {tools.fields.length < MAX_TOOLS && (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-12 w-full"
          onClick={() => tools.append({ ...NEW_TOOL })}
        >
          <Plus aria-hidden /> Add tool
        </Button>
      )}
    </div>
  );
}

function ToolCondition({ form, index }: { form: Form; index: number }) {
  const id = `tool-${index}-condition`;
  return (
    <FormField id={id} label="Condition">
      <Controller
        name={`tools.${index}.condition`}
        control={form.control}
        render={({ field }) => (
          <Select value={field.value} onValueChange={field.onChange}>
            <SelectTrigger id={id} className="h-12 w-full text-base">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {(Object.keys(resultLabels) as InspectionResult[]).map(
                (result) => (
                  <SelectItem key={result} value={result}>
                    {resultLabels[result]}
                  </SelectItem>
                ),
              )}
            </SelectContent>
          </Select>
        )}
      />
    </FormField>
  );
}

function RemarksStep({ form }: { form: Form }) {
  const { errors } = form.formState;
  return (
    <div className="space-y-5">
      <FormField
        id="trip-remarks"
        label="Remarks"
        error={errors.remarks?.message}
      >
        <Textarea
          id="trip-remarks"
          rows={4}
          className="text-base"
          aria-invalid={!!errors.remarks}
          {...form.register('remarks')}
        />
      </FormField>
      <FormField
        id="trip-comments"
        label="Comments"
        optional
        error={errors.comments?.message}
      >
        <Textarea
          id="trip-comments"
          rows={3}
          className="text-base"
          {...form.register('comments')}
        />
      </FormField>
    </div>
  );
}

function ReviewStep({ form, capturedAt }: { form: Form; capturedAt?: string }) {
  const values = form.getValues();
  const flagged = inspectionItems.filter(
    ({ key }) => values.inspection[key] !== 'GOOD',
  );
  return (
    <div className="space-y-5">
      {flagged.length > 0 && (
        <Alert>
          <TriangleAlert aria-hidden />
          <AlertTitle>Maintenance will be notified</AlertTitle>
          <AlertDescription>
            {flagged
              .map(
                ({ key, label }) =>
                  `${label}: ${resultLabels[values.inspection[key]]}`,
              )
              .join(', ')}
          </AlertDescription>
        </Alert>
      )}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3">
        <dt className="text-muted-foreground">Started</dt>
        <dd>
          {formatManilaDateTime(capturedAt ?? resolveStart(values) ?? '')}
        </dd>
        <dt className="text-muted-foreground">Odometer in</dt>
        <dd className="font-mono">{formatOdometer(values.odometerIn)}</dd>
        <dt className="text-muted-foreground">Tools</dt>
        <dd>{values.tools.length || 'None'}</dd>
        <dt className="text-muted-foreground">Remarks</dt>
        <dd className="whitespace-pre-wrap">{values.remarks}</dd>
      </dl>
    </div>
  );
}
