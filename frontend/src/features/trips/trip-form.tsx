'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, Trash2, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { JSX } from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import type { FieldPath, UseFormReturn } from 'react-hook-form';
import { toast } from 'sonner';
import { Combobox } from '@/components/forms/combobox';
import { DecimalInput } from '@/components/forms/decimal-input';
import { CameraField } from '@/components/forms/file-upload-field';
import { showFormError } from '@/components/forms/form-errors';
import { FormField } from '@/components/forms/form-field';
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
import { lookupKeys, listActiveLookups } from '@/features/lookups/api';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import {
  formatManilaDateTime,
  formatOdometer,
  fromManilaDateTimeInput,
  toManilaDateTimeInput,
} from '@/lib/formatters';
import {
  checklistUrl,
  getNewTripContext,
  inspectionItems,
  resultLabels,
  tripKeys,
  tripUrl,
} from './api';
import type { InspectionResult, Trip, VehicleChoice } from './api';
import { InspectionStep } from './inspection-field';
import { MAX_TOOLS, tripFormSchema, tripSteps } from './schemas';
import type { TripFormValues } from './schemas';

type Form = UseFormReturn<TripFormValues>;
type Field = FieldPath<TripFormValues>;
const FIELDS = tripSteps.flatMap(({ fields }) => fields);
const NEW_TOOL = {
  name: '',
  quantity: '1',
  condition: 'GOOD',
  notes: '',
} as const;

function defaults(trip?: Trip, vehicle?: VehicleChoice | null): TripFormValues {
  return {
    vehicleId: trip?.vehicle.id ?? vehicle?.id ?? '',
    startedAt: toManilaDateTimeInput(
      trip ? new Date(trip.startedAt) : new Date(),
    ),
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

function toBody(values: TripFormValues) {
  return {
    vehicleId: values.vehicleId,
    startedAt: fromManilaDateTimeInput(values.startedAt),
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

/** A correction sends only what changed; the vehicle and driver stay (AC-30.1). */
function changedBody(
  values: TripFormValues,
  dirty: Partial<Record<keyof TripFormValues, unknown>>,
) {
  const body = {
    ...toBody(values),
    odometerOut: values.odometerOut || undefined,
    odometerOutPhotoId: values.odometerOutPhotoId || undefined,
  };
  return Object.fromEntries(
    Object.entries(body).filter(
      ([key, value]) =>
        key !== 'vehicleId' &&
        value !== undefined &&
        dirty[key as keyof TripFormValues],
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
  const context = useQuery({
    queryKey: tripKeys.context,
    queryFn: ({ signal }) => getNewTripContext(signal),
    enabled: !trip,
    retry: false,
  });
  if (!trip && context.isPending)
    return <Skeleton className="h-96 w-full rounded-xl" />;
  if (!trip && context.isError)
    return (
      <Alert variant="destructive">
        <AlertDescription>
          The trip form couldn&apos;t load. Check your connection and try again.
        </AlertDescription>
      </Alert>
    );
  const open = context.data?.openChecklist;
  if (!trip && open)
    return (
      <OpenTripAlert
        id={open.id}
        message={`Your trip on ${open.vehicle.plateNumber} is still open. End it before starting another.`}
      />
    );
  return (
    <TripSteps
      csrfToken={csrfToken}
      trip={trip}
      vehicles={context.data}
      onDone={onDone}
      onCancel={onCancel}
    />
  );
}

function OpenTripAlert({ id, message }: { id: string; message: string }) {
  return (
    <Alert>
      <TriangleAlert aria-hidden />
      <AlertTitle>{message}</AlertTitle>
      <AlertDescription>
        <Link className="font-medium underline" href={tripUrl(id)}>
          Open that trip
        </Link>
      </AlertDescription>
    </Alert>
  );
}

function TripSteps({
  csrfToken,
  trip,
  vehicles,
  onDone,
  onCancel,
}: {
  csrfToken: string;
  trip?: Trip;
  vehicles?: {
    assignedVehicle: VehicleChoice | null;
    availableVehicles: VehicleChoice[];
  };
  onDone?: (saved: Trip) => void;
  onCancel?: () => void;
}): JSX.Element {
  const isOffice = !!onDone;
  const router = useRouter();
  const queryClient = useQueryClient();
  const idempotencyKey = useIdempotencyKey();
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(0);
  const [failure, setFailure] = useState<'network' | string | null>(null);
  const [openTripId, setOpenTripId] = useState<string | null>(null);
  const form = useForm<TripFormValues>({
    resolver: zodResolver(tripFormSchema),
    defaultValues: defaults(trip, vehicles?.assignedVehicle),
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

  async function save(values: TripFormValues): Promise<void> {
    setFailure(null);
    setOpenTripId(null);
    const saved = await getBrowserApi().request<Trip>(
      trip ? checklistUrl(trip.id) : '/checklists',
      trip
        ? {
            method: 'PATCH',
            csrfToken,
            json: changedBody(values, form.formState.dirtyFields),
          }
        : {
            method: 'POST',
            csrfToken,
            json: toBody(values),
            headers: { 'Idempotency-Key': idempotencyKey },
          },
    );
    void queryClient.invalidateQueries({ queryKey: tripKeys.all });
    toast.success(trip ? 'Trip saved' : 'Trip started');
    if (onDone) onDone(saved);
    else router.push(trip ? tripUrl(saved.id) : '/m');
  }

  async function submit(values: TripFormValues): Promise<void> {
    const missingPhoto = trip && photoNeeded(values, trip);
    if (missingPhoto) {
      setStep(1);
      form.setError(missingPhoto, {
        message: 'Take a new photo for the changed reading.',
      });
      return;
    }
    try {
      await save(values);
    } catch (error) {
      handleSaveError(error);
    }
  }

  function handleSaveError(error: unknown): void {
    if (!(error instanceof ApiError)) {
      setFailure('network');
      return;
    }
    if (error.code === 'CHECKLIST_OPEN_EXISTS') {
      setOpenTripId(error.details[0]?.message ?? null);
      return;
    }
    if (error.code === 'ODOMETER_BELOW_PREVIOUS') {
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
    const isValid = await form.trigger([...tripSteps[step].fields]);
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
      {openTripId && (
        <OpenTripAlert
          id={openTripId}
          message="This vehicle already has an open trip. End it first."
        />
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
          {tripSteps.slice(0, -1).map(({ title }, index) => (
            <section key={title} className="space-y-4">
              <h3 className="text-base font-semibold">{title}</h3>
              <StepBody
                step={index}
                form={form}
                csrfToken={csrfToken}
                trip={trip}
                choices={choices}
                lockedVehicle={trip.vehicle}
                lastOut={lastOut}
              />
            </section>
          ))}
          {trip.status === 'COMPLETED' && (
            <section className="space-y-4">
              <h3 className="text-base font-semibold">Odometer out</h3>
              <OdometerOutFields form={form} csrfToken={csrfToken} />
            </section>
          )}
        </DialogBody>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={form.formState.isSubmitting}
            onClick={onCancel}
          >
            Cancel
          </Button>
          <Button type="submit" isPending={form.formState.isSubmitting}>
            Save changes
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
        {!trip && (
          <Button asChild variant="ghost" size="sm" className="-ml-2">
            <Link href="/m">
              <ArrowLeft aria-hidden /> Cancel trip
            </Link>
          </Button>
        )}
        <StepHeader step={step} headingRef={heading} />
        {alerts}
        <StepBody
          step={step}
          form={form}
          csrfToken={csrfToken}
          trip={trip}
          choices={choices}
          lockedVehicle={trip?.vehicle ?? vehicles?.assignedVehicle ?? null}
          lastOut={lastOut}
        />
      </div>
      <ActionBar
        step={step}
        isLast={isLast}
        isSubmitting={form.formState.isSubmitting}
        hasFailed={failure === 'network'}
        isEdit={!!trip}
        onBack={() => setStep(step - 1)}
        onNext={() => void goNext()}
      />
    </form>
  );
}

/** BR-28: the photo field still showing the old photo for a changed reading, if any. */
function photoNeeded(
  values: TripFormValues,
  trip: Trip,
): 'odometerInPhotoId' | 'odometerOutPhotoId' | null {
  if (
    Number(values.odometerIn) !== Number(trip.odometerIn) &&
    values.odometerInPhotoId === trip.odometerInPhoto.id
  )
    return 'odometerInPhotoId';
  if (
    trip.odometerOut &&
    Number(values.odometerOut) !== Number(trip.odometerOut) &&
    values.odometerOutPhotoId === trip.odometerOutPhoto?.id
  )
    return 'odometerOutPhotoId';
  return null;
}

function OdometerOutFields({
  form,
  csrfToken,
}: {
  form: Form;
  csrfToken: string;
}) {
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
            hint="A changed reading needs a new photo."
          />
        )}
      />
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
    <div className="space-y-3">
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
}: {
  step: number;
  isLast: boolean;
  isSubmitting: boolean;
  hasFailed: boolean;
  isEdit: boolean;
  onBack: () => void;
  onNext: () => void;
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
          size="lg"
          className={step > 0 ? 'h-12 flex-[4]' : 'h-12 flex-1'}
          isPending={isSubmitting}
        >
          {saveLabel}
        </Button>
      ) : (
        <Button
          key="continue"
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
}: {
  step: number;
  form: Form;
  csrfToken: string;
  trip?: Trip;
  choices: VehicleChoice[];
  lockedVehicle: { plateNumber: string; brand: string; model: string } | null;
  lastOut?: string | null;
}): JSX.Element {
  if (step === 0)
    return <VehicleStep form={form} choices={choices} locked={lockedVehicle} />;
  if (step === 1)
    return (
      <OdometerStep
        form={form}
        csrfToken={csrfToken}
        lastOut={lastOut}
        isEdit={!!trip}
      />
    );
  if (step === 2) return <InspectionAnswers form={form} />;
  if (step === 3) return <ToolsStep form={form} />;
  if (step === 4) return <RemarksStep form={form} />;
  return <ReviewStep form={form} />;
}

function useSiteOptions() {
  const sites = useQuery({
    queryKey: lookupKeys.list('SITE_AREA', true),
    queryFn: ({ signal }) => listActiveLookups('SITE_AREA', signal),
    retry: false,
  });
  return {
    isPending: sites.isPending,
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
}: {
  form: Form;
  choices: VehicleChoice[];
  locked: { plateNumber: string; brand: string; model: string } | null;
}) {
  const sites = useSiteOptions();
  const { errors } = form.formState;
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
      <FormField
        id="trip-started-at"
        label="Date and time"
        error={errors.startedAt?.message}
      >
        <Input
          id="trip-started-at"
          type="datetime-local"
          className="h-12 text-base"
          aria-invalid={!!errors.startedAt}
          {...form.register('startedAt')}
        />
      </FormField>
      {(['originSiteId', 'destinationSiteId'] as const).map((name) => (
        <Controller
          key={name}
          name={name}
          control={form.control}
          render={({ field, fieldState }) => (
            <Combobox
              label={name === 'originSiteId' ? 'Origin' : 'Destination'}
              options={sites.options}
              value={field.value}
              onChange={field.onChange}
              disabled={sites.isPending}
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
}: {
  form: Form;
  csrfToken: string;
  lastOut?: string | null;
  isEdit: boolean;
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
                  ? 'A changed reading needs a new photo.'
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
            category="ODOMETER_PHOTO"
            label="Photo of the odometer"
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

function ReviewStep({ form }: { form: Form }) {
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
          {formatManilaDateTime(
            fromManilaDateTimeInput(values.startedAt) ?? '',
          )}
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
