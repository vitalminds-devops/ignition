'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import type { UseFormReturn } from 'react-hook-form';
import { toast } from 'sonner';
import {
  CancelButton,
  UnsavedChanges,
} from '@/components/forms/unsaved-changes';
import { Combobox } from '@/components/forms/combobox';
import {
  ConfirmWarningsDialog,
  useWarningConfirmation,
} from '@/components/forms/confirm-warnings-dialog';
import { DatePicker } from '@/components/forms/date-picker';
import { DecimalInput, MoneyInput } from '@/components/forms/decimal-input';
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
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { driverKeys, driverName } from '@/features/drivers/api';
import type { Driver } from '@/features/drivers/api';
import { allOptions } from '@/lib/list-options';
import { useLookupOptions } from '@/features/lookups/use-lookup-options';
import { vehicleKeys } from '@/features/vehicles/api';
import type { Vehicle } from '@/features/vehicles/api';
import { getBrowserApi } from '@/lib/api-client';
import { formatOdometer, manilaToday } from '@/lib/formatters';
import { useManilaToday } from '@/lib/use-manila-today';
import { fuelApiPath, fuelEntryUrl, fuelKeys } from './api';
import type { FuelEntry } from './api';
import { previewPricePerLiter } from './price-per-liter';
import { fuelFormSchema } from './schemas';
import type { FuelFormValues } from './schemas';

type Form = UseFormReturn<FuelFormValues>;
type FuelBody = Record<string, unknown>;

const FIELDS = [
  'purchaseDate',
  'consumerType',
  'vehicleId',
  'containerId',
  'odometer',
  'poNumber',
  'poAmount',
  'actualAmount',
  'liters',
  'salesInvoice',
  'fuelStationId',
  'departmentId',
  'siteAreaId',
  'driverId',
  'note',
] as const satisfies readonly (keyof FuelFormValues)[];
const CONSUMER_FIELDS = new Set([
  'consumerType',
  'vehicleId',
  'containerId',
  'odometer',
]);
const OPTIONAL_TO_NULL = new Set(['salesInvoice', 'driverId', 'note']);

function defaults(entry?: FuelEntry, vehicle?: Vehicle): FuelFormValues {
  return {
    purchaseDate: entry?.purchaseDate ?? manilaToday(),
    consumerType: entry?.consumerType ?? 'VEHICLE',
    vehicleId: entry?.vehicle?.id ?? vehicle?.id ?? '',
    containerId: entry?.container?.id ?? '',
    odometer: entry?.odometer ?? '',
    poNumber: entry?.poNumber ?? '',
    poAmount: entry?.poAmount.amount ?? '',
    actualAmount: entry?.actualAmount.amount ?? '',
    liters: entry?.liters ?? '',
    salesInvoice: entry?.salesInvoice ?? '',
    fuelStationId: entry?.fuelStation.id ?? '',
    departmentId: entry?.department.id ?? '',
    siteAreaId: entry?.siteArea.id ?? '',
    driverId: entry?.driver?.id ?? vehicle?.currentDriver?.id ?? '',
    note: entry?.note ?? '',
  };
}

/**
 * The request body. Only the chosen consumer's fields are sent (the other
 * side as null); on edit only changed fields, plus the whole consumer if any
 * part of it changed. Empty optional fields are sent as null.
 */
export function fuelPayload(
  values: FuelFormValues,
  dirtyFields?: Partial<Record<keyof FuelFormValues, unknown>>,
): FuelBody {
  const isVehicle = values.consumerType === 'VEHICLE';
  const consumer = {
    consumerType: values.consumerType,
    vehicleId: isVehicle ? values.vehicleId : null,
    containerId: isVehicle ? null : values.containerId,
    odometer: isVehicle ? values.odometer : null,
  };
  const isConsumerDirty =
    !dirtyFields ||
    [...CONSUMER_FIELDS].some(
      (field) => dirtyFields[field as keyof FuelFormValues],
    );
  const others = Object.fromEntries(
    Object.entries(values)
      .filter(([key]) => !CONSUMER_FIELDS.has(key))
      .filter(
        ([key]) => !dirtyFields || dirtyFields[key as keyof FuelFormValues],
      )
      .map(([key, value]) => [
        key,
        OPTIONAL_TO_NULL.has(key) && value === '' ? null : value,
      ]),
  );
  return isConsumerDirty ? { ...consumer, ...others } : others;
}

/**
 * §4.9: the New fuel entry and Edit form, one `lg` Dialog body without tabs.
 * A new entry sends one Idempotency-Key for the life of the form, so a retry
 * or a confirmed odometer jump never records the purchase twice.
 */
export function FuelForm({
  entry,
  vehicle,
  csrfToken,
  onSaved,
  onCancel,
}: {
  entry?: FuelEntry;
  vehicle?: Vehicle;
  csrfToken: string;
  onSaved: (saved: FuelEntry) => void;
  onCancel: () => void;
}) {
  const queryClient = useQueryClient();
  const idempotencyKey = useIdempotencyKey();
  const schema = useMemo(
    () => fuelFormSchema(entry?.purchaseDate),
    [entry?.purchaseDate],
  );
  const form = useForm<FuelFormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaults(entry, vehicle),
  });
  const confirmation = useWarningConfirmation<FuelBody>(save);
  const { isSubmitting, isDirty, dirtyFields } = form.formState;

  async function save(json: FuelBody & { confirmWarnings?: string[] }) {
    const saved = await getBrowserApi().request<FuelEntry>(
      entry ? fuelEntryUrl(entry.id) : fuelApiPath,
      {
        method: entry ? 'PATCH' : 'POST',
        json,
        csrfToken,
        headers: entry ? undefined : { 'Idempotency-Key': idempotencyKey },
      },
    );
    queryClient.setQueryData(fuelKeys.detail(saved.id), saved);
    void queryClient.invalidateQueries({ queryKey: fuelKeys.lists });
    // The vehicle's latest odometer comes from fuel.
    void queryClient.invalidateQueries({ queryKey: ['vehicles'] });
    toast.success(entry ? 'Fuel entry saved' : 'Fuel entry recorded');
    onSaved(saved);
  }

  async function submit(values: FuelFormValues): Promise<void> {
    const json = fuelPayload(values, entry ? dirtyFields : undefined);
    if (entry && !Object.keys(json).length) {
      onCancel();
      return;
    }
    try {
      await confirmation.submit(json);
    } catch (error) {
      showFormError(error, FIELDS, form.setError);
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void form.handleSubmit(submit)(event)}
      className="flex min-h-0 flex-1 flex-col"
    >
      <DialogBody className="gap-8">
        <PurchaseSection form={form} entry={entry} fixedVehicle={vehicle} />
        <PaymentSection form={form} entry={entry} />
        <ChargeSection form={form} entry={entry} />
      </DialogBody>
      <DialogFooter>
        <CancelButton disabled={isSubmitting} onClick={onCancel} />
        <Button type="submit" isPending={isSubmitting} data-tour="fuel-save">
          {entry ? 'Save changes' : 'Record fuel'}
        </Button>
      </DialogFooter>
      <ConfirmWarningsDialog
        warnings={confirmation.confirmation?.warnings ?? null}
        onConfirm={confirmation.confirm}
        onCancel={confirmation.cancel}
        onError={(error) => {
          confirmation.cancel();
          showFormError(error, FIELDS, form.setError);
        }}
      />
      <UnsavedChanges when={isDirty} />
    </form>
  );
}

function useVehicleOptions(enabled: boolean) {
  const company = useQuery({
    queryKey: [...vehicleKeys.lists, 'picker', { isDisposed: 'false' }],
    queryFn: ({ signal }) =>
      allOptions<Vehicle>('/vehicles', { isDisposed: 'false' }, signal),
    enabled,
    retry: false,
  });
  const personal = useQuery({
    queryKey: [...vehicleKeys.lists, 'picker', { ownership: 'PERSONAL' }],
    queryFn: ({ signal }) =>
      allOptions<Vehicle>('/vehicles', { ownership: 'PERSONAL' }, signal),
    enabled,
    retry: false,
  });
  const vehicles = [...(company.data ?? []), ...(personal.data ?? [])];
  return {
    vehicles,
    options: vehicles.map((vehicle) => ({
      value: vehicle.id,
      label: `${vehicle.plateNumber} · ${vehicle.brand} ${vehicle.model}`,
    })),
    isPending: enabled && (company.isPending || personal.isPending),
  };
}

function PurchaseSection({
  form,
  entry,
  fixedVehicle,
}: {
  form: Form;
  entry?: FuelEntry;
  fixedVehicle?: Vehicle;
}) {
  const today = useManilaToday();
  const consumerType = useWatch({
    control: form.control,
    name: 'consumerType',
  });
  const vehicleId = useWatch({ control: form.control, name: 'vehicleId' });
  const vehicles = useVehicleOptions(!fixedVehicle);
  const [autofilledDriver, setAutofilledDriver] =
    useState<Vehicle['currentDriver']>(null);
  const containers = useLookupOptions('CONTAINER', entry?.container);
  const drivers = useQuery({
    queryKey: [...driverKeys.lists, 'picker', { isActive: 'true' }],
    queryFn: ({ signal }) =>
      allOptions<Driver>('/drivers', { isActive: 'true' }, signal),
    retry: false,
  });
  const driverOptions = (drivers.data ?? []).map((driver) => ({
    value: driver.id,
    label: driverName(driver),
  }));
  const savedDriver = entry?.driver ?? fixedVehicle?.currentDriver;
  for (const driver of [savedDriver, autofilledDriver]) {
    if (driver && !driverOptions.some(({ value }) => value === driver.id)) {
      driverOptions.push({ value: driver.id, label: driver.name });
    }
  }
  const vehicleOptions = [...vehicles.options];
  if (
    entry?.vehicle &&
    !vehicleOptions.some(({ value }) => value === entry.vehicle?.id)
  ) {
    vehicleOptions.push({
      value: entry.vehicle.id,
      label: entry.vehicle.plateNumber,
    });
  }
  const picked =
    fixedVehicle ?? vehicles.vehicles.find(({ id }) => id === vehicleId);
  // The entry being edited is one of the vehicle's readings; don't hint with itself.
  const lastOdometer = entry ? null : picked?.latestOdometer;
  const isVehicle = consumerType === 'VEHICLE';

  function pickVehicle(id: string): void {
    form.setValue('vehicleId', id, { shouldDirty: true, shouldValidate: true });
    const driver = vehicles.vehicles.find(
      (option) => option.id === id,
    )?.currentDriver;
    if (driver && !form.getValues('driverId')) {
      setAutofilledDriver(driver);
      form.setValue('driverId', driver.id, { shouldDirty: true });
    }
  }

  return (
    <FormSection title="Purchase" data-tour="fuel-purchase">
      <div className="grid gap-4 sm:grid-cols-2">
        <Controller
          name="purchaseDate"
          control={form.control}
          render={({ field, fieldState }) => (
            <DatePicker
              label="Purchase date"
              value={field.value}
              max={today}
              ref={field.ref}
              onChange={(value) => field.onChange(value ?? '')}
              error={fieldState.error?.message}
            />
          )}
        />
        {!fixedVehicle && (
          <Controller
            name="consumerType"
            control={form.control}
            render={({ field }) => (
              <FormField id="consumerType" label="Charged to">
                <RadioGroup
                  id="consumerType"
                  aria-label="Charged to"
                  value={field.value}
                  onValueChange={(value) => {
                    field.onChange(value);
                    form.clearErrors(['vehicleId', 'containerId', 'odometer']);
                  }}
                  className="flex h-10 items-center gap-6"
                >
                  {(
                    [
                      ['VEHICLE', 'Vehicle'],
                      ['CONTAINER', 'Container'],
                    ] as const
                  ).map(([value, label]) => (
                    <div key={value} className="flex items-center gap-2">
                      <RadioGroupItem value={value} id={'consumer-' + value} />
                      <Label htmlFor={'consumer-' + value}>{label}</Label>
                    </div>
                  ))}
                </RadioGroup>
              </FormField>
            )}
          />
        )}
      </div>
      {isVehicle ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {fixedVehicle ? (
            <div className="grid gap-1.5">
              <p className="text-[13px] font-medium">Vehicle</p>
              <p className="font-mono">{fixedVehicle.plateNumber}</p>
            </div>
          ) : (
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
          )}
          <Controller
            name="odometer"
            control={form.control}
            render={({ field, fieldState }) => (
              <DecimalInput
                allowOverPrecision
                ref={field.ref}
                id="odometer"
                label="Odometer (km)"
                decimalPlaces={1}
                placeholder="45210.5"
                value={field.value}
                onChange={field.onChange}
                error={fieldState.error?.message}
                hint={
                  lastOdometer
                    ? `Last fuel odometer: ${formatOdometer(lastOdometer)}`
                    : undefined
                }
              />
            )}
          />
        </div>
      ) : (
        <Controller
          name="containerId"
          control={form.control}
          render={({ field, fieldState }) => (
            <LookupSelect
              id="containerId"
              label="Container"
              value={field.value}
              onChange={field.onChange}
              lookup={containers}
              error={fieldState.error?.message}
            />
          )}
        />
      )}
      <Controller
        name="driverId"
        control={form.control}
        render={({ field, fieldState }) => (
          <Combobox
            label="Driver"
            optional
            options={driverOptions}
            value={field.value}
            onChange={field.onChange}
            disabled={drivers.isPending}
            error={fieldState.error?.message}
          />
        )}
      />
    </FormSection>
  );
}

function PaymentSection({ form, entry }: { form: Form; entry?: FuelEntry }) {
  const stations = useLookupOptions('FUEL_STATION', entry?.fuelStation);
  const [actualAmount, liters] = useWatch({
    control: form.control,
    name: ['actualAmount', 'liters'],
  });
  const price = previewPricePerLiter(actualAmount, liters);
  const errors = form.formState.errors;
  const invoiceError = errors.salesInvoice?.message;
  const poError = errors.poNumber?.message;
  return (
    <FormSection title="Payment" data-tour="fuel-payment">
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="poNumber" label="PO number" error={poError}>
          <Input
            id="poNumber"
            placeholder="PO-26-0001"
            aria-invalid={Boolean(poError)}
            aria-describedby={describedBy('poNumber', { error: poError })}
            {...form.register('poNumber')}
          />
        </FormField>
        <Controller
          name="poAmount"
          control={form.control}
          render={({ field, fieldState }) => (
            <MoneyInput
              allowOverPrecision
              ref={field.ref}
              id="poAmount"
              label="PO amount"
              placeholder="0.00"
              value={field.value}
              onChange={field.onChange}
              error={fieldState.error?.message}
            />
          )}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Controller
          name="actualAmount"
          control={form.control}
          render={({ field, fieldState }) => (
            <MoneyInput
              allowOverPrecision
              ref={field.ref}
              id="actualAmount"
              label="Actual amount"
              placeholder="0.00"
              value={field.value}
              onChange={field.onChange}
              error={fieldState.error?.message}
            />
          )}
        />
        <Controller
          name="liters"
          control={form.control}
          render={({ field, fieldState }) => (
            <DecimalInput
              allowOverPrecision
              ref={field.ref}
              id="liters"
              label="Liters"
              decimalPlaces={3}
              placeholder="0.000"
              value={field.value}
              onChange={field.onChange}
              error={fieldState.error?.message}
              hint={
                <span aria-live="polite">
                  {price ? `₱${price} per liter` : 'Price per liter shows here'}
                </span>
              }
            />
          )}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          id="salesInvoice"
          label="Sales invoice"
          optional
          error={invoiceError}
          hint="You can add it later."
        >
          <Input
            id="salesInvoice"
            placeholder="SI-000123"
            aria-invalid={Boolean(invoiceError)}
            aria-describedby={describedBy('salesInvoice', {
              error: invoiceError,
              hint: invoiceError ? undefined : true,
            })}
            {...form.register('salesInvoice')}
          />
        </FormField>
        <Controller
          name="fuelStationId"
          control={form.control}
          render={({ field, fieldState }) => (
            <LookupSelect
              id="fuelStationId"
              label="Fuel station"
              value={field.value}
              onChange={field.onChange}
              lookup={stations}
              error={fieldState.error?.message}
            />
          )}
        />
      </div>
    </FormSection>
  );
}

function ChargeSection({ form, entry }: { form: Form; entry?: FuelEntry }) {
  const departments = useLookupOptions('DEPARTMENT', entry?.department);
  const siteAreas = useLookupOptions('SITE_AREA', entry?.siteArea);
  const noteError = form.formState.errors.note?.message;
  return (
    <FormSection title="Charge to" data-tour="fuel-charge">
      <div className="grid gap-4 sm:grid-cols-2">
        <Controller
          name="departmentId"
          control={form.control}
          render={({ field, fieldState }) => (
            <Combobox
              label="Department"
              options={departments.options}
              value={field.value}
              onChange={field.onChange}
              disabled={departments.isPending}
              error={fieldState.error?.message}
              hint={departments.hint}
            />
          )}
        />
        <Controller
          name="siteAreaId"
          control={form.control}
          render={({ field, fieldState }) => (
            <Combobox
              label="Site area"
              options={siteAreas.options}
              value={field.value}
              onChange={field.onChange}
              disabled={siteAreas.isPending}
              error={fieldState.error?.message}
              hint={siteAreas.hint}
            />
          )}
        />
      </div>
      <FormField id="fuel-note" label="Note" optional error={noteError}>
        <Textarea
          id="fuel-note"
          rows={3}
          maxLength={2000}
          placeholder="Anything the fleet office should know about this purchase"
          aria-invalid={Boolean(noteError)}
          aria-describedby={describedBy('fuel-note', { error: noteError })}
          {...form.register('note')}
        />
      </FormField>
    </FormSection>
  );
}

function LookupSelect({
  id,
  label,
  value,
  onChange,
  lookup,
  error,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  lookup: ReturnType<typeof useLookupOptions>;
  error?: string;
}) {
  return (
    <FormField id={id} label={label} error={error} hint={lookup.hint}>
      <Select
        value={value}
        onValueChange={onChange}
        disabled={lookup.isPending}
      >
        <SelectTrigger
          id={id}
          className="w-full"
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy(id, { error, hint: lookup.hint })}
        >
          <SelectValue placeholder={'Choose a ' + label.toLowerCase()} />
        </SelectTrigger>
        <SelectContent>
          {lookup.options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FormField>
  );
}
