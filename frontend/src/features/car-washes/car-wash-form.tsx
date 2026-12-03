'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import type { JSX } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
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
import type { VehicleRef } from '@/features/trips/api';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { manilaToday } from '@/lib/formatters';
import {
  carWashKeys,
  carWashesPath,
  carWashUrl,
  listWashVehicleOptions,
  loadWashOptions,
  washVehicleLabel,
} from './api';
import type { CarWash } from './api';
import { CarWashPhoto } from './car-wash-photo';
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
  | { mode: 'driver'; assignedVehicle: VehicleRef | null; wash?: never }
  | { mode: 'office'; assignedVehicle?: never; wash?: CarWash };

interface FormProps {
  csrfToken: string;
  onSaved: (wash: CarWash) => void;
  onCancel: () => void;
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
  wash,
  csrfToken,
  onSaved,
  onCancel,
}: FormProps & Mode): JSX.Element {
  const [today] = useState(manilaToday);
  const [isUploading, setIsUploading] = useState(false);
  const office = mode === 'office';
  const initialVehicle = wash?.vehicle ?? assignedVehicle;
  const idempotencyKey = useIdempotencyKey();
  const queryClient = useQueryClient();
  const id = useId();
  const locationId = id + '-location';
  const notesId = id + '-notes';
  const form = useForm<CarWashFormValues>({
    resolver: zodResolver(carWashFormSchema(today, office)),
    defaultValues: {
      vehicleId: initialVehicle?.id ?? '',
      driverId: wash?.driver.id ?? '',
      washDate: wash?.washDate ?? today,
      location: wash?.location ?? '',
      notes: wash?.notes ?? '',
      photoFileId: wash?.photo.id ?? '',
    },
  });
  const { isSubmitting, errors } = form.formState;
  const vehicles = useQuery({
    queryKey: carWashKeys.vehicles,
    queryFn: ({ signal }) => listWashVehicleOptions(signal),
    retry: false,
  });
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

  async function submit(values: CarWashFormValues): Promise<void> {
    if (isUploading) return;
    const { driverId, notes, ...fields } = values;
    try {
      const saved = await getBrowserApi().request<CarWash>(
        wash ? carWashUrl(wash.id) : carWashesPath,
        {
          method: wash ? 'PATCH' : 'POST',
          csrfToken,
          headers: wash ? undefined : { 'Idempotency-Key': idempotencyKey },
          json: {
            ...fields,
            notes: notes || null,
            ...(office ? { driverId } : {}),
          },
        },
      );
      queryClient.setQueryData(carWashKeys.detail(saved.id), saved);
      void queryClient.invalidateQueries({ queryKey: carWashKeys.lists });
      toast.success(wash ? 'Car wash saved' : 'Car wash recorded');
      onSaved(saved);
    } catch (error) {
      const field =
        error instanceof ApiError ? BUSINESS_FIELDS[error.code] : undefined;
      if (field && error instanceof ApiError) {
        form.setError(field, { type: 'server', message: error.message });
      } else {
        showFormError(error, FIELDS, form.setError);
      }
    }
  }

  const fields = (
    <div className="grid gap-6">
      <FormSection title="Wash details">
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
          <Controller
            control={form.control}
            name="washDate"
            render={({ field, fieldState }) => (
              <DatePicker
                label="Wash date"
                value={field.value}
                onChange={(day) => field.onChange(day ?? '')}
                max={today}
                disabled={isSubmitting}
                error={fieldState.error?.message}
              />
            )}
          />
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
      <FormSection title="Photo">
        <Controller
          control={form.control}
          name="photoFileId"
          render={({ field, fieldState }) => (
            <div className="space-y-2">
              {wash && field.value === wash.photo.id && (
                <CarWashPhoto photo={wash.photo} />
              )}
              <CameraField
                category="CAR_WASH_PHOTO"
                label="Wash photo"
                csrfToken={csrfToken}
                value={field.value}
                onChange={(photoId) => field.onChange(photoId ?? '')}
                onPendingChange={setIsUploading}
                disabled={isSubmitting}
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
      <Button
        type="button"
        variant="outline"
        className={office ? undefined : 'h-12'}
        onClick={onCancel}
        disabled={isSubmitting}
      >
        Cancel
      </Button>
      <Button
        type="submit"
        className={office ? undefined : 'h-12 flex-1'}
        disabled={isUploading}
        isPending={isSubmitting}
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
          <div className="min-h-0 flex-1 overflow-y-auto pb-4">{fields}</div>
          <div className="-mx-4 flex shrink-0 gap-3 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {actions}
          </div>
        </>
      )}
    </form>
  );
}
