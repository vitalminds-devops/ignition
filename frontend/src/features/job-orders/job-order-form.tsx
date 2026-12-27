'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import type { FieldPath, UseFormReturn } from 'react-hook-form';
import { toast } from 'sonner';
import { Combobox } from '@/components/forms/combobox';
import {
  ConfirmWarningsDialog,
  useWarningConfirmation,
} from '@/components/forms/confirm-warnings-dialog';
import { DatePicker } from '@/components/forms/date-picker';
import { DecimalInput } from '@/components/forms/decimal-input';
import { showFormError } from '@/components/forms/form-errors';
import {
  describedBy,
  FormField,
  FormSection,
} from '@/components/forms/form-field';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useIdempotencyKey } from '@/components/forms/use-idempotency-key';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import { driverKeys, driverName } from '@/features/drivers/api';
import { recordName } from '@/features/maintenance-directory/directory';
import type { DirectoryRecord } from '@/features/maintenance-directory/directory';
import type { Driver } from '@/features/drivers/api';
import type { Vehicle } from '@/features/vehicles/api';
import { allOptions } from '@/lib/list-options';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { vehicleKeys } from '@/features/vehicles/api';
import { getBrowserApi } from '@/lib/api-client';
import { EARLIEST_WORK_DAY, manilaToday, workDayError } from '@/lib/formatters';
import { useManilaToday } from '@/lib/use-manila-today';
import { jobOrderKeys, jobOrdersPath, jobOrderUrl, SERVICE_TYPES } from './api';
import type { JobOrder } from './api';
import { JoNumberInput } from './jo-number-input';
import { MaterialsEditor, useMaterialParts } from './materials-editor';
import { jobOrderFormSchema } from './schemas';
import type { JobOrderFormValues } from './schemas';
import { orderCostIssue, pricedMaterials } from './totals';

type Form = UseFormReturn<JobOrderFormValues>;
type Body = Record<string, unknown>;

/** What a new job order starts from: a vehicle, or a flagged trip checklist (AC-29.2). */
export interface JobOrderPrefill {
  vehicleId?: string;
  driverId?: string;
  odometer?: string;
  complaint?: string;
  sourceChecklistId?: string;
}

const FIELDS = [
  'serviceType',
  'vehicleId',
  'driverId',
  'mechanicId',
  'dateRequested',
  'numberSeq',
  'odometer',
  'complaint',
  'diagnosis',
  'workDescription',
  'remarks',
  'otherCost',
  'materials',
  'dateStarted',
  'dateCompleted',
] as const satisfies readonly (keyof JobOrderFormValues)[];
const LINE_FIELDS = [
  'description',
  'quantity',
  'unit',
  'unitPrice',
  'remarks',
] as const;
const OPTIONAL_TO_NULL = new Set([
  'driverId',
  'mechanicId',
  'odometer',
  'diagnosis',
  'workDescription',
  'remarks',
  'dateStarted',
  'dateCompleted',
]);
const EDIT_ONLY = new Set(['dateStarted', 'dateCompleted']);

export function formDefaults(
  order?: JobOrder,
  prefill?: JobOrderPrefill,
): JobOrderFormValues {
  return {
    serviceType: order?.serviceType ?? 'REPAIR',
    vehicleId: order?.vehicle.id ?? prefill?.vehicleId ?? '',
    driverId: order?.driver?.id ?? prefill?.driverId ?? '',
    mechanicId: order?.mechanic?.id ?? '',
    dateRequested: order?.dateRequested ?? manilaToday(),
    numberSeq: '',
    odometer: order?.odometer ?? prefill?.odometer ?? '',
    complaint: order?.complaint ?? prefill?.complaint ?? '',
    diagnosis: order?.diagnosis ?? '',
    workDescription: order?.workDescription ?? '',
    remarks: order?.remarks ?? '',
    otherCost: order?.otherCost.amount ?? '',
    materials: (order?.materials ?? []).map((line) => ({
      sparePartId: line.sparePart?.id ?? '',
      description: line.description,
      quantity: line.quantity,
      unit: line.unit,
      unitPrice: line.unitPrice.amount,
      remarks: line.remarks ?? '',
    })),
    dateStarted: order?.dateStarted ?? '',
    dateCompleted: order?.dateCompleted ?? '',
  };
}

/**
 * The request body. A new order sends every field; an edit sends only the
 * changed ones, and the whole materials list when any line changed (the
 * server replaces the lines). Empty optional fields are sent as null.
 */
export function jobOrderPayload(
  values: JobOrderFormValues,
  dirtyFields?: Partial<Record<keyof JobOrderFormValues, unknown>>,
): Body {
  const entries = Object.entries(values)
    .filter(([key]) => dirtyFields || !EDIT_ONLY.has(key))
    .filter(
      ([key]) => !dirtyFields || dirtyFields[key as keyof JobOrderFormValues],
    )
    // A blank JO number takes the next automatic one (AC-17.4).
    .filter(([key, value]) => key !== 'numberSeq' || value !== '')
    .map(([key, value]) => {
      if (key === 'materials')
        return [
          key,
          values.materials.map((line) => ({
            description: line.description,
            quantity: line.quantity,
            unit: line.unit,
            unitPrice: line.unitPrice,
            sparePartId: line.sparePartId || null,
            remarks: line.remarks || null,
          })),
        ];
      if (key === 'otherCost') return [key, value || '0'];
      if (key === 'numberSeq') return [key, Number(value)];
      return [key, OPTIONAL_TO_NULL.has(key) && value === '' ? null : value];
    });
  return Object.fromEntries(entries);
}

function errorFields(values: JobOrderFormValues) {
  return [
    ...FIELDS,
    ...values.materials.flatMap((_, index) =>
      LINE_FIELDS.map((field) => `materials.${index}.${field}` as const),
    ),
  ] as FieldPath<JobOrderFormValues>[];
}

const REQUEST_STEP = {
  target: 'job-order-request',
  title: 'Describe the request',
  body: 'Pick the vehicle and service type, then say what is wrong. The driver fills in from the current assignment.',
};
const MATERIALS_STEP = {
  target: 'job-order-materials',
  title: 'Add materials',
  body: 'List the parts and supplies. Picking a spare part fills in its name, unit, and last price.',
};
const NEW_JOB_ORDER_TUTORIAL = [
  REQUEST_STEP,
  MATERIALS_STEP,
  {
    target: 'job-order-save',
    title: 'Save it as a draft',
    body: 'Creating saves a draft. Submit it for approval from the job order.',
  },
];
const EDIT_JOB_ORDER_TUTORIAL = [
  REQUEST_STEP,
  MATERIALS_STEP,
  {
    target: 'job-order-save',
    title: 'Save your changes',
    body: 'If a change sends the job order back for approval, you are asked to confirm first.',
  },
];

/**
 * §4.10: the job order form, the one office form that is a page. Odometer
 * and approval-reset warnings go through the shared confirmation dialog.
 */
export function JobOrderForm({
  order,
  prefill,
  csrfToken,
}: {
  order?: JobOrder;
  prefill?: JobOrderPrefill;
  csrfToken: string;
}) {
  useTutorial(
    order
      ? {
          id: 'page:job-order-edit',
          label: 'This page',
          steps: EDIT_JOB_ORDER_TUTORIAL,
        }
      : {
          id: 'page:job-order-new',
          label: 'This page',
          steps: NEW_JOB_ORDER_TUTORIAL,
        },
  );
  const router = useRouter();
  const queryClient = useQueryClient();
  const parts = useMaterialParts();
  const idempotencyKey = useIdempotencyKey();
  const form = useForm<JobOrderFormValues>({
    resolver: zodResolver(jobOrderFormSchema),
    defaultValues: formDefaults(order, prefill),
  });
  const confirmation = useWarningConfirmation<Body>(save);
  const { isSubmitting, isDirty, dirtyFields } = form.formState;
  const backHref = order ? jobOrderUrl(order.id) : jobOrdersPath;
  const [isLeaving, setIsLeaving] = useState(false);
  useLeaveGuard(isDirty && !form.formState.isSubmitSuccessful);

  async function save(json: Body & { confirmWarnings?: string[] }) {
    const saved = await getBrowserApi().request<JobOrder>(
      order ? jobOrderUrl(order.id) : jobOrdersPath,
      {
        method: order ? 'PATCH' : 'POST',
        // The checklist link is set once, on create (AC-29.2).
        json:
          !order && prefill?.sourceChecklistId
            ? { ...json, sourceChecklistId: prefill.sourceChecklistId }
            : json,
        csrfToken,
        // A retry after a lost reply never creates a second job order.
        headers: order ? undefined : { 'Idempotency-Key': idempotencyKey },
      },
    );
    queryClient.setQueryData(jobOrderKeys.detail(saved.id), saved);
    void queryClient.invalidateQueries({ queryKey: jobOrderKeys.all });
    // Status and maintenance totals on the vehicle follow its job orders.
    void queryClient.invalidateQueries({ queryKey: ['vehicles'] });
    toast.success(order ? 'Job order saved' : 'Job order created');
    router.push(jobOrderUrl(saved.id));
  }

  async function submit(values: JobOrderFormValues): Promise<void> {
    const requestedError =
      values.dateRequested !== order?.dateRequested &&
      workDayError(values.dateRequested);
    if (requestedError) {
      form.setError(
        'dateRequested',
        { message: requestedError },
        { shouldFocus: true },
      );
      return;
    }
    const json = jobOrderPayload(values, order ? dirtyFields : undefined);
    if (order) {
      const startChanged =
        'dateStarted' in json &&
        (values.dateStarted || null) !== order.dateStarted;
      const endChanged =
        'dateCompleted' in json &&
        (values.dateCompleted || null) !== order.dateCompleted;
      const start = startChanged ? values.dateStarted : order.dateStarted;
      const end = endChanged ? values.dateCompleted : order.dateCompleted;
      const changed = [
        { name: 'dateStarted', day: start, changed: startChanged },
        { name: 'dateCompleted', day: end, changed: endChanged },
      ] as const;
      const invalid = changed.find(
        ({ day, changed }) => changed && day && workDayError(day),
      );
      if (invalid) {
        form.setError(
          invalid.name,
          { message: workDayError(invalid.day ?? '') },
          { shouldFocus: true },
        );
        return;
      }
      if ((startChanged || endChanged) && start && end && end < start) {
        form.setError(
          endChanged ? 'dateCompleted' : 'dateStarted',
          {
            message: endChanged
              ? 'Choose a completion date on or after the start date.'
              : 'Choose a start date on or before the completion date.',
          },
          { shouldFocus: true },
        );
        return;
      }
    }
    if (!order || 'materials' in json || 'otherCost' in json) {
      const { error } = orderCostIssue(
        pricedMaterials(values.materials, order?.materials, parts.data),
        values.otherCost,
      );
      if (error) {
        form.setError('materials', { message: error });
        document.getElementById('job-order-materials-section')?.focus();
        return;
      }
    }
    if (order && !Object.keys(json).length) {
      router.push(backHref);
      return;
    }
    try {
      await confirmation.submit(json);
    } catch (error) {
      showSaveError(error, values);
    }
  }

  function showSaveError(error: unknown, values: JobOrderFormValues) {
    showFormError(error, errorFields(values), form.setError, (field) => {
      if (field === 'materials')
        document.getElementById('job-order-materials-section')?.focus();
      else form.setFocus(field);
    });
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void form.handleSubmit(submit)(event)}
      className="space-y-6"
    >
      {!order && prefill?.sourceChecklistId && (
        <p className="text-sm text-muted-foreground">
          <Link
            href={
              '/checklists/' + encodeURIComponent(prefill.sourceChecklistId)
            }
            className="font-medium text-foreground underline"
          >
            Linked to trip checklist
          </Link>
          . Saving creates a draft that stays linked to it.
        </p>
      )}
      <Card data-tour="job-order-request">
        <CardContent className="space-y-8">
          <RequestSection form={form} order={order} />
          <WorkSection form={form} isEdit={Boolean(order)} />
        </CardContent>
      </Card>
      <Card>
        <CardContent>
          <FormSection
            title="Materials and cost"
            description="Drag a line by its handle to change the order. Picking a spare part fills in the name, unit, and last price."
          >
            <MaterialsEditor
              form={form}
              saved={order?.materials}
              parts={parts}
            />
          </FormSection>
        </CardContent>
      </Card>
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={isSubmitting}
          onClick={() => (isDirty ? setIsLeaving(true) : router.push(backHref))}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          isPending={isSubmitting}
          data-tour="job-order-save"
        >
          {order ? 'Save changes' : 'Create job order'}
        </Button>
      </div>
      <AlertDialog open={isLeaving} onOpenChange={setIsLeaving}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard your changes?</AlertDialogTitle>
            <AlertDialogDescription>
              The changes to this job order haven&apos;t been saved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction onClick={() => router.push(backHref)}>
              Discard changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <ConfirmWarningsDialog
        warnings={confirmation.confirmation?.warnings ?? null}
        onConfirm={confirmation.confirm}
        onCancel={confirmation.cancel}
        onError={(error) => {
          confirmation.cancel();
          showSaveError(error, form.getValues());
        }}
      />
    </form>
  );
}

/** Asks before closing or reloading the tab with unsaved changes. */
function useLeaveGuard(isActive: boolean): void {
  useEffect(() => {
    if (!isActive) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isActive]);
}

function usePeople() {
  const vehicles = useQuery({
    queryKey: [...vehicleKeys.lists, 'picker', { isDisposed: 'false' }],
    queryFn: ({ signal }) =>
      allOptions<Vehicle>('/vehicles', { isDisposed: 'false' }, signal),
    retry: false,
  });
  const drivers = useQuery({
    queryKey: [...driverKeys.lists, 'picker', { isActive: 'true' }],
    queryFn: ({ signal }) =>
      allOptions<Driver>('/drivers', { isActive: 'true' }, signal),
    retry: false,
  });
  const mechanics = useQuery({
    queryKey: ['mechanics', 'picker'],
    queryFn: ({ signal }) =>
      allOptions<DirectoryRecord>('/mechanics', { isActive: 'true' }, signal),
    retry: false,
  });
  return { vehicles, drivers, mechanics };
}

/** Keeps a saved choice selectable when it's no longer in the active list. */
function withCurrent(
  options: { value: string; label: string }[],
  current?: { id: string; name: string } | null,
) {
  if (current && !options.some(({ value }) => value === current.id))
    return [...options, { value: current.id, label: current.name }];
  return options;
}

function RequestSection({ form, order }: { form: Form; order?: JobOrder }) {
  const { vehicles, drivers, mechanics } = usePeople();
  const [autofilledDriver, setAutofilledDriver] =
    useState<Vehicle['currentDriver']>(null);
  const vehicleOptions = withCurrent(
    (vehicles.data ?? []).map((vehicle) => ({
      value: vehicle.id,
      label: `${vehicle.plateNumber} · ${vehicle.brand} ${vehicle.model}`,
    })),
    order && { id: order.vehicle.id, name: order.vehicle.plateNumber },
  );
  const driverOptions = withCurrent(
    withCurrent(
      (drivers.data ?? []).map((driver) => ({
        value: driver.id,
        label: driverName(driver),
      })),
      order?.driver,
    ),
    autofilledDriver,
  );
  const mechanicOptions = withCurrent(
    (mechanics.data ?? []).map((mechanic) => ({
      value: mechanic.id,
      label: recordName(mechanic),
    })),
    order?.mechanic,
  );

  const today = useManilaToday();
  function pickVehicle(id: string): void {
    form.setValue('vehicleId', id, { shouldDirty: true, shouldValidate: true });
    const driver = vehicles.data?.find(
      (vehicle) => vehicle.id === id,
    )?.currentDriver;
    if (driver && !form.getValues('driverId')) {
      setAutofilledDriver(driver);
      form.setValue('driverId', driver.id, { shouldDirty: true });
    }
  }

  return (
    <FormSection title="Request">
      <Controller
        name="serviceType"
        control={form.control}
        render={({ field }) => (
          <FormField id="serviceType" label="Service type">
            <RadioGroup
              id="serviceType"
              aria-label="Service type"
              value={field.value}
              onValueChange={field.onChange}
              className="flex h-10 items-center gap-6"
            >
              {Object.entries(SERVICE_TYPES).map(([value, label]) => (
                <div key={value} className="flex items-center gap-2">
                  <RadioGroupItem value={value} id={'service-' + value} />
                  <Label htmlFor={'service-' + value}>{label}</Label>
                </div>
              ))}
            </RadioGroup>
          </FormField>
        )}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <Controller
          name="vehicleId"
          control={form.control}
          render={({ field, fieldState }) => (
            <Combobox
              label="Vehicle"
              options={vehicleOptions}
              value={field.value}
              onChange={pickVehicle}
              disabled={vehicles.isPending}
              error={fieldState.error?.message}
            />
          )}
        />
        <Controller
          name="driverId"
          control={form.control}
          render={({ field }) => (
            <Combobox
              label="Driver"
              optional
              options={driverOptions}
              value={field.value}
              onChange={field.onChange}
              disabled={drivers.isPending}
            />
          )}
        />
        <Controller
          name="mechanicId"
          control={form.control}
          render={({ field }) => (
            <Combobox
              label="Mechanic"
              optional
              options={mechanicOptions}
              value={field.value}
              onChange={field.onChange}
              disabled={mechanics.isPending}
            />
          )}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Controller
          name="dateRequested"
          control={form.control}
          render={({ field, fieldState }) => (
            <DatePicker
              ref={field.ref}
              label="Date requested"
              value={field.value}
              min={EARLIEST_WORK_DAY}
              max={today}
              onChange={(value) => field.onChange(value ?? '')}
              error={fieldState.error?.message}
            />
          )}
        />
        {!order && (
          <Controller
            name="numberSeq"
            control={form.control}
            render={({ field, fieldState }) => (
              <JoNumberInput
                id="numberSeq"
                year={form.watch('dateRequested').slice(0, 4)}
                optional
                placeholder="Next number"
                hint="Leave blank for the next number."
                value={field.value}
                onChange={field.onChange}
                error={fieldState.error?.message}
              />
            )}
          />
        )}
        <Controller
          name="odometer"
          control={form.control}
          render={({ field, fieldState }) => (
            <DecimalInput
              id="odometer"
              label="Odometer (km)"
              optional
              decimalPlaces={1}
              placeholder="45210.5"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              error={fieldState.error?.message}
            />
          )}
        />
      </div>
      <TextArea form={form} name="complaint" label="Complaint" />
    </FormSection>
  );
}

function WorkSection({ form, isEdit }: { form: Form; isEdit: boolean }) {
  return (
    <FormSection title="Work">
      <div className="grid gap-4 lg:grid-cols-2">
        <TextArea form={form} name="diagnosis" label="Diagnosis" optional />
        <TextArea
          form={form}
          name="workDescription"
          label="Work description"
          optional
        />
      </div>
      <TextArea form={form} name="remarks" label="Remarks" optional />
      {isEdit && (
        <div className="grid gap-4 sm:grid-cols-3">
          {(['dateStarted', 'dateCompleted'] as const).map((name) => (
            <Controller
              key={name}
              name={name}
              control={form.control}
              render={({ field, fieldState }) => (
                <DatePicker
                  ref={field.ref}
                  label={
                    name === 'dateStarted'
                      ? 'Date started (optional)'
                      : 'Date completed (optional)'
                  }
                  value={field.value || null}
                  min={EARLIEST_WORK_DAY}
                  onChange={(value) => field.onChange(value ?? '')}
                  error={fieldState.error?.message}
                />
              )}
            />
          ))}
        </div>
      )}
    </FormSection>
  );
}

const TEXT_PLACEHOLDERS = {
  complaint: 'Engine overheats after 20 minutes of driving',
  diagnosis: 'Radiator hose leaking at the lower clamp',
  workDescription: 'Replace the lower radiator hose and refill coolant',
  remarks: 'Anything the approver should know',
} as const;

function TextArea({
  form,
  name,
  label,
  optional,
}: {
  form: Form;
  name: 'complaint' | 'diagnosis' | 'workDescription' | 'remarks';
  label: string;
  optional?: boolean;
}) {
  const error = form.formState.errors[name]?.message;
  const hint = 'Use 5,000 characters or fewer.';
  return (
    <FormField
      id={name}
      label={label}
      optional={optional}
      error={error}
      hint={hint}
    >
      <Textarea
        id={name}
        rows={3}
        placeholder={TEXT_PLACEHOLDERS[name]}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy(name, {
          error,
          hint: error ? undefined : hint,
        })}
        {...form.register(name)}
      />
    </FormField>
  );
}
