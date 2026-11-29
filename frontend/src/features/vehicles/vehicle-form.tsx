'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Controller, useForm, useWatch } from 'react-hook-form';
import type { UseFormReturn } from 'react-hook-form';
import { toast } from 'sonner';
import { Combobox } from '@/components/forms/combobox';
import { showFormError } from '@/components/forms/form-errors';
import {
  describedBy,
  FormField,
  FormSection,
  SwitchField,
} from '@/components/forms/form-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { listActiveLookups, lookupKeys } from '@/features/lookups/api';
import type { LookupType } from '@/features/lookups/api';
import { getBrowserApi } from '@/lib/api-client';
import { vehicleKeys, vehiclesPath, vehicleUrl } from './api';
import type { Vehicle } from './api';
import { FirstPeriodSection } from './first-period-section';
import { renewalDates } from '@/features/compliance/period-dialog';
import {
  COMPANY_FORM_FIELDS,
  FIRST_PERIOD_TYPES,
  OWNER_FORM_FIELDS,
  vehicleFormSchema,
} from './schemas';
import type { PeriodDraft, VehicleFormValues } from './schemas';

type Form = UseFormReturn<VehicleFormValues>;
type TextName =
  | 'plateNumber'
  | 'brand'
  | 'model'
  | 'mvNumber'
  | 'orNumber'
  | 'ownerFirstName'
  | 'ownerMiddleName'
  | 'ownerLastName';

const FIELDS = Object.keys(
  vehicleFormSchema.shape,
) as (keyof VehicleFormValues)[];
const OPTIONAL_TO_NULL = new Set([
  'partnerId',
  'mvNumber',
  'orNumber',
  'ownerMiddleName',
]);
const NO_PARTNER = 'none';

function defaults(vehicle?: Vehicle): VehicleFormValues {
  return {
    ownership: vehicle?.ownership ?? 'COMPANY',
    plateNumber: vehicle?.plateNumber ?? '',
    brand: vehicle?.brand ?? '',
    model: vehicle?.model ?? '',
    companyId: vehicle?.company?.id ?? '',
    categoryId: vehicle?.category?.id ?? '',
    partnerId: vehicle?.partner?.id ?? '',
    mvNumber: vehicle?.mvNumber ?? '',
    orNumber: vehicle?.orNumber ?? '',
    hasTopLoad: vehicle?.hasTopLoad ?? false,
    ownerFirstName: vehicle?.owner?.firstName ?? '',
    ownerMiddleName: vehicle?.owner?.middleName ?? '',
    ownerLastName: vehicle?.owner?.lastName ?? '',
    ownerDepartmentId: vehicle?.owner?.department.id ?? '',
    firstPeriods: {
      REGISTRATION: emptyDraft('REGISTRATION'),
      INSURANCE: emptyDraft('INSURANCE'),
    },
  };
}

function emptyDraft(type: (typeof FIRST_PERIOD_TYPES)[number]): PeriodDraft {
  return {
    include: false,
    referenceNumber: '',
    documentFileId: '',
    ...renewalDates([], type),
  };
}

/** The request body: only the active ownership's fields, and on edit only the changed ones. */
export function vehiclePayload(
  values: VehicleFormValues,
  dirtyFields?: Partial<Record<keyof VehicleFormValues, unknown>>,
): Record<string, unknown> {
  const skipped = new Set<string>(
    values.ownership === 'COMPANY' ? OWNER_FORM_FIELDS : COMPANY_FORM_FIELDS,
  );
  skipped.add('firstPeriods');
  if (dirtyFields) skipped.add('ownership');
  const initialPeriods =
    !dirtyFields && values.ownership === 'COMPANY'
      ? FIRST_PERIOD_TYPES.filter(
          (type) => values.firstPeriods[type].include,
        ).map((type) => {
          const { referenceNumber, startDate, endDate, documentFileId } =
            values.firstPeriods[type];
          return { type, referenceNumber, startDate, endDate, documentFileId };
        })
      : [];
  const body = Object.fromEntries(
    Object.entries(values)
      .filter(([key]) => !skipped.has(key))
      .filter(
        ([key]) => !dirtyFields || dirtyFields[key as keyof VehicleFormValues],
      )
      .map(([key, value]) => [
        key,
        OPTIONAL_TO_NULL.has(key) && value === '' ? null : value,
      ]),
  );
  return initialPeriods.length ? { ...body, initialPeriods } : body;
}

/** §4.3: one form for create and edit; ownership switches the fields and is locked on edit. */
export function VehicleForm({
  vehicle,
  csrfToken,
}: {
  vehicle?: Vehicle;
  csrfToken: string;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const form = useForm<VehicleFormValues>({
    resolver: zodResolver(vehicleFormSchema),
    defaultValues: defaults(vehicle),
  });
  const ownership = useWatch({ control: form.control, name: 'ownership' });
  const { isSubmitting, dirtyFields } = form.formState;

  async function submit(values: VehicleFormValues): Promise<void> {
    const json = vehiclePayload(values, vehicle ? dirtyFields : undefined);
    if (vehicle && !Object.keys(json).length) {
      router.push(vehiclesPath + '/' + vehicle.id);
      return;
    }
    try {
      const saved = await getBrowserApi().request<Vehicle>(
        vehicle ? vehicleUrl(vehicle.id) : '/vehicles',
        { method: vehicle ? 'PATCH' : 'POST', json, csrfToken },
      );
      queryClient.setQueryData(vehicleKeys.detail(saved.id), saved);
      void queryClient.invalidateQueries({ queryKey: vehicleKeys.lists });
      toast.success(
        vehicle ? 'Vehicle saved' : saved.plateNumber + ' registered',
      );
      router.push(vehiclesPath + '/' + saved.id);
    } catch (error) {
      showFormError(error, FIELDS, form.setError);
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void form.handleSubmit(submit)(event)}
      className="max-w-3xl space-y-8"
    >
      <OwnershipField form={form} isLocked={Boolean(vehicle)} />
      <FormSection title="Vehicle">
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField
            form={form}
            name="plateNumber"
            label="Plate number"
            className="font-mono uppercase"
            uppercase
          />
          <TextField form={form} name="brand" label="Brand" />
          <TextField form={form} name="model" label="Model" />
        </div>
        <Controller
          name="hasTopLoad"
          control={form.control}
          render={({ field }) => (
            <SwitchField
              id="hasTopLoad"
              label="Has top load"
              description="The vehicle carries a top load rack."
            >
              <Switch
                id="hasTopLoad"
                checked={field.value}
                onCheckedChange={field.onChange}
                aria-describedby="hasTopLoad-description"
              />
            </SwitchField>
          )}
        />
      </FormSection>
      {ownership === 'COMPANY' ? (
        <>
          <CompanySection form={form} vehicle={vehicle} />
          {!vehicle &&
            FIRST_PERIOD_TYPES.map((type) => (
              <FirstPeriodSection
                key={type}
                form={form}
                type={type}
                csrfToken={csrfToken}
              />
            ))}
        </>
      ) : (
        <OwnerSection form={form} vehicle={vehicle} />
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" asChild>
          <Link href={vehicle ? vehiclesPath + '/' + vehicle.id : vehiclesPath}>
            Cancel
          </Link>
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting && <Spinner />}
          {isSubmitting
            ? 'Saving'
            : vehicle
              ? 'Save changes'
              : 'Register vehicle'}
        </Button>
      </div>
    </form>
  );
}

function OwnershipField({ form, isLocked }: { form: Form; isLocked: boolean }) {
  return (
    <FormSection
      title="Ownership"
      description={
        isLocked
          ? "Ownership can't change after a vehicle is registered."
          : 'Personal vehicles are staff-owned and appear only in fuel and reports.'
      }
    >
      <Controller
        name="ownership"
        control={form.control}
        render={({ field }) => (
          <RadioGroup
            aria-label="Ownership"
            value={field.value}
            onValueChange={field.onChange}
            disabled={isLocked}
            className="flex gap-6"
          >
            {(['COMPANY', 'PERSONAL'] as const).map((value) => (
              <div key={value} className="flex items-center gap-2">
                <RadioGroupItem value={value} id={'ownership-' + value} />
                <Label htmlFor={'ownership-' + value}>
                  {value === 'COMPANY' ? 'Company' : 'Personal'}
                </Label>
              </div>
            ))}
          </RadioGroup>
        )}
      />
    </FormSection>
  );
}

function TextField({
  form,
  name,
  label,
  optional,
  className,
  uppercase,
}: {
  form: Form;
  name: TextName;
  label: string;
  optional?: boolean;
  className?: string;
  uppercase?: boolean;
}) {
  const error = form.formState.errors[name]?.message;
  return (
    <FormField id={name} label={label} optional={optional} error={error}>
      <Input
        id={name}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy(name, { error })}
        className={className}
        {...form.register(name, {
          setValueAs: (value: string) =>
            uppercase ? value.toUpperCase() : value,
        })}
      />
    </FormField>
  );
}

/** Active values for a picker, plus the record's current value even if it's been deactivated. */
function useLookupOptions(
  type: LookupType,
  current?: { id: string; name: string } | null,
) {
  const query = useQuery({
    queryKey: lookupKeys.list(type, true),
    queryFn: ({ signal }) => listActiveLookups(type, signal),
    retry: false,
  });
  const options = (query.data ?? []).map(({ id, name }) => ({
    value: id,
    label: name,
  }));
  if (current && !options.some(({ value }) => value === current.id))
    options.push({ value: current.id, label: current.name });
  const hint = query.isError ? (
    <span>
      Couldn&apos;t load the list.{' '}
      <button
        type="button"
        className="underline"
        onClick={() => void query.refetch()}
      >
        Retry
      </button>
    </span>
  ) : undefined;
  return { options, isPending: query.isPending, hint };
}

function CompanySection({ form, vehicle }: { form: Form; vehicle?: Vehicle }) {
  const companies = useLookupOptions('VEHICLE_COMPANY', vehicle?.company);
  const categories = useLookupOptions('VEHICLE_CATEGORY', vehicle?.category);
  const partners = useLookupOptions('PARTNER', vehicle?.partner);
  return (
    <FormSection title="Company vehicle">
      <div className="grid gap-4 sm:grid-cols-3">
        <Controller
          name="companyId"
          control={form.control}
          render={({ field, fieldState }) => (
            <Combobox
              label="Company"
              options={companies.options}
              value={field.value}
              onChange={field.onChange}
              disabled={companies.isPending}
              error={fieldState.error?.message}
              hint={companies.hint}
            />
          )}
        />
        <LookupSelect
          form={form}
          name="categoryId"
          label="Category"
          lookup={categories}
        />
        <LookupSelect
          form={form}
          name="partnerId"
          label="Partner"
          lookup={partners}
          optional
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField form={form} name="mvNumber" label="MV number" optional />
        <TextField form={form} name="orNumber" label="OR number" optional />
      </div>
    </FormSection>
  );
}

function LookupSelect({
  form,
  name,
  label,
  lookup,
  optional,
}: {
  form: Form;
  name: 'categoryId' | 'partnerId';
  label: string;
  lookup: ReturnType<typeof useLookupOptions>;
  optional?: boolean;
}) {
  return (
    <Controller
      name={name}
      control={form.control}
      render={({ field, fieldState }) => {
        const error = fieldState.error?.message;
        return (
          <FormField
            id={name}
            label={label}
            optional={optional}
            error={error}
            hint={lookup.hint}
          >
            <Select
              value={field.value || (optional ? NO_PARTNER : '')}
              onValueChange={(value) =>
                field.onChange(value === NO_PARTNER ? '' : value)
              }
              disabled={lookup.isPending}
            >
              <SelectTrigger
                id={name}
                ref={field.ref}
                className="w-full"
                aria-invalid={Boolean(error)}
                aria-describedby={describedBy(name, {
                  error,
                  hint: lookup.hint,
                })}
              >
                <SelectValue placeholder={'Choose a ' + label.toLowerCase()} />
              </SelectTrigger>
              <SelectContent>
                {optional && (
                  <SelectItem value={NO_PARTNER}>
                    No {label.toLowerCase()}
                  </SelectItem>
                )}
                {lookup.options.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
        );
      }}
    />
  );
}

function OwnerSection({ form, vehicle }: { form: Form; vehicle?: Vehicle }) {
  const departments = useLookupOptions(
    'DEPARTMENT',
    vehicle?.owner?.department,
  );
  return (
    <FormSection title="Owner">
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField form={form} name="ownerFirstName" label="First name" />
        <TextField
          form={form}
          name="ownerMiddleName"
          label="Middle name"
          optional
        />
        <TextField form={form} name="ownerLastName" label="Last name" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Controller
          name="ownerDepartmentId"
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
      </div>
    </FormSection>
  );
}
