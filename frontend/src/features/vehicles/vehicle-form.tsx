'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import type { FieldErrors, FieldPath, UseFormReturn } from 'react-hook-form';
import { toast } from 'sonner';
import {
  CancelButton,
  UnsavedChanges,
} from '@/components/forms/unsaved-changes';
import { Combobox } from '@/components/forms/combobox';
import { showFormError } from '@/components/forms/form-errors';
import {
  describedBy,
  FormField,
  FormSection,
  SwitchField,
} from '@/components/forms/form-field';
import { Button } from '@/components/ui/button';
import { DialogBody, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Label } from '@/components/ui/label';
import { useLookupOptions } from '@/features/lookups/use-lookup-options';
import type { TutorialStep } from '@/features/tutorials/tutorial-model';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { vehicleKeys, vehicleUrl } from './api';
import type { Vehicle } from './api';
import { FirstPeriodSection } from './first-period-section';
import { renewalDates } from '@/features/compliance/period-dialog';
import {
  COMPANY_FORM_FIELDS,
  FIRST_PERIOD_TYPES,
  firstPeriodTypes,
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

const TEXT_LIMITS: Record<TextName, number> = {
  plateNumber: 20,
  brand: 60,
  model: 60,
  mvNumber: 30,
  orNumber: 30,
  ownerFirstName: 100,
  ownerMiddleName: 100,
  ownerLastName: 100,
};

const PLACEHOLDERS: Record<TextName, string> = {
  plateNumber: 'ABC 1234',
  brand: 'Toyota',
  model: 'Hilux',
  mvNumber: '1301-00000123456',
  orNumber: '123456789',
  ownerFirstName: 'Juan',
  ownerMiddleName: 'Santos',
  ownerLastName: 'Dela Cruz',
};

const FIELDS = Object.keys(
  vehicleFormSchema.shape,
) as (keyof VehicleFormValues)[];
const PERIOD_FIELDS = FIRST_PERIOD_TYPES.flatMap((type) =>
  (
    [
      'startDate',
      'endDate',
      'referenceNumber',
      'documentFileId',
      'crDocumentFileId',
    ] as const
  ).map((field) => `firstPeriods.${type}.${field}` as const),
);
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
      TOP_LOAD: emptyDraft('TOP_LOAD'),
    },
  };
}

function emptyDraft(type: (typeof FIRST_PERIOD_TYPES)[number]): PeriodDraft {
  return {
    include: false,
    referenceNumber: '',
    documentFileId: '',
    crDocumentFileId: '',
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
  // BR-40: left on from before switching to Personal.
  else if (values.ownership === 'PERSONAL') skipped.add('hasTopLoad');
  const initialPeriods =
    !dirtyFields && values.ownership === 'COMPANY'
      ? firstPeriodTypes(values.hasTopLoad)
          .filter((type) => values.firstPeriods[type].include)
          .map((type) => {
            const {
              referenceNumber,
              startDate,
              endDate,
              documentFileId,
              crDocumentFileId,
            } = values.firstPeriods[type];
            return {
              type,
              referenceNumber,
              startDate,
              endDate,
              documentFileId,
              ...(type === 'REGISTRATION' && { crDocumentFileId }),
            };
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

type FormTab = 'vehicle' | (typeof FIRST_PERIOD_TYPES)[number];
// Only the shown tab carries `vehicle-fields`: hidden tabs keep their size, so their anchors would count as shown.
const CREATE_VEHICLE_STEPS: TutorialStep[] = [
  {
    target: 'vehicle-tabs',
    title: 'Fill in the vehicle and its first coverage',
    body: 'Vehicle holds the ownership and details. Registration, insurance, and (with Has top load on) top load are optional: add the current papers here, or later from the Compliance tab.',
  },
  {
    target: 'vehicle-fields',
    title: 'Complete the vehicle',
    body: 'Pick Company or Personal first, since it changes the fields. Fields not marked optional are required, and what you enter stays when you switch tabs.',
  },
  {
    target: 'vehicle-save',
    title: 'Register the vehicle',
    body: 'Saves the vehicle and opens its profile.',
  },
];

const EDIT_VEHICLE_STEPS: TutorialStep[] = [
  {
    target: 'vehicle-fields',
    title: 'Change what’s wrong or out of date',
    body: 'Ownership can’t change after a vehicle is registered. Coverage periods are changed on the Compliance tab.',
  },
  {
    target: 'vehicle-save',
    title: 'Save the changes',
    body: 'Only the fields you changed are saved, and the vehicle’s history records them.',
  },
];

const TAB_LABELS: Record<FormTab, string> = {
  vehicle: 'Vehicle',
  REGISTRATION: 'Registration',
  INSURANCE: 'Insurance',
  TOP_LOAD: 'Top load',
};

/** The tab holding the first invalid field, so a failed submit shows its error. */
export function tabWithError(errors: FieldErrors<VehicleFormValues>): FormTab {
  const { firstPeriods, ...vehicleErrors } = errors;
  if (Object.keys(vehicleErrors).length || !firstPeriods) return 'vehicle';
  return FIRST_PERIOD_TYPES.find((type) => firstPeriods[type]) ?? 'vehicle';
}

/**
 * §4.3: one form for the Add and Edit vehicle Dialogs; ownership switches the
 * fields and is locked on edit. A new Company vehicle puts its first periods
 * on their own tabs. It renders DialogBody and DialogFooter itself; the parent
 * owns what happens after a save (`onSaved`) and on `onCancel`.
 */
export function VehicleForm({
  vehicle,
  csrfToken,
  onSaved,
  onCancel,
}: {
  vehicle?: Vehicle;
  csrfToken: string;
  onSaved: (saved: Vehicle) => void;
  onCancel: () => void;
}) {
  useTutorial({
    id: vehicle ? 'action:vehicle.edit' : 'action:vehicle.create',
    label: vehicle ? 'Edit vehicle' : 'New vehicle',
    steps: vehicle ? EDIT_VEHICLE_STEPS : CREATE_VEHICLE_STEPS,
  });
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<FormTab>('vehicle');
  const [focusField, setFocusField] = useState<{
    field: FieldPath<VehicleFormValues>;
  }>();
  const form = useForm<VehicleFormValues>({
    resolver: zodResolver(
      vehicleFormSchema.superRefine(({ plateNumber }, context) => {
        if (
          plateNumber !== vehicle?.plateNumber.trim() &&
          !/[A-Za-z0-9]/.test(plateNumber)
        ) {
          context.addIssue({
            code: 'custom',
            path: ['plateNumber'],
            message: 'Enter a plate number with a letter or digit.',
          });
        }
      }),
    ),
    defaultValues: defaults(vehicle),
  });
  const ownership = useWatch({ control: form.control, name: 'ownership' });
  const hasTopLoad = useWatch({ control: form.control, name: 'hasTopLoad' });
  const periodTypes = firstPeriodTypes(hasTopLoad);
  const { isSubmitting, isDirty, dirtyFields } = form.formState;
  const { setFocus } = form;
  useEffect(() => {
    if (focusField) setFocus(focusField.field);
  }, [focusField, tab, setFocus]);
  const hasPeriodTabs = !vehicle && ownership === 'COMPANY';

  async function submit(values: VehicleFormValues): Promise<void> {
    const json = vehiclePayload(values, vehicle ? dirtyFields : undefined);
    if (vehicle && values.plateNumber === vehicle.plateNumber.trim())
      delete json.plateNumber;
    if (vehicle && !Object.keys(json).length) {
      onCancel();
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
      onSaved(saved);
    } catch (error) {
      const submittedTypes = firstPeriodTypes(values.hasTopLoad).filter(
        (type) => values.firstPeriods[type].include,
      );
      const failure =
        error instanceof ApiError && json.initialPeriods
          ? new ApiError(error.status, {
              ...error,
              message: error.message,
              details: error.details.map((detail) => {
                const path = /^initialPeriods\.(\d+)\.(.+)$/.exec(detail.field);
                const type = path && submittedTypes[Number(path[1])];
                return type
                  ? { ...detail, field: `firstPeriods.${type}.${path[2]}` }
                  : detail;
              }),
            })
          : error;
      showFormError(
        failure,
        [...FIELDS, ...PERIOD_FIELDS],
        form.setError,
        (field) => {
          const target = FIRST_PERIOD_TYPES.find((type) =>
            field.startsWith(`firstPeriods.${type}.`),
          );
          setTab(target ?? 'vehicle');
          setFocusField({ field });
        },
      );
    }
  }

  const vehicleFields = <VehicleFields form={form} vehicle={vehicle} />;
  return (
    <form
      noValidate
      onSubmit={(event) =>
        void form.handleSubmit(submit, (errors) =>
          setTab(tabWithError(errors)),
        )(event)
      }
      className="flex min-h-0 flex-1 flex-col"
    >
      {hasPeriodTabs ? (
        <Tabs
          value={tab}
          onValueChange={(value) => setTab(value as FormTab)}
          className="min-h-0 flex-1 gap-0"
        >
          <TabsList className="mx-6 mb-6 shrink-0" data-tour="vehicle-tabs">
            {(['vehicle', ...periodTypes] as const).map((value) => (
              <TabsTrigger key={value} value={value}>
                {TAB_LABELS[value]}
              </TabsTrigger>
            ))}
          </TabsList>
          <DialogBody className="grid">
            <TabContent value="vehicle" isActive={tab === 'vehicle'}>
              {vehicleFields}
            </TabContent>
            {periodTypes.map((type) => (
              <TabContent key={type} value={type} isActive={tab === type}>
                <FirstPeriodSection
                  form={form}
                  type={type}
                  csrfToken={csrfToken}
                />
              </TabContent>
            ))}
          </DialogBody>
        </Tabs>
      ) : (
        <DialogBody className="gap-8" data-tour="vehicle-fields">
          {vehicleFields}
        </DialogBody>
      )}
      <DialogFooter>
        <CancelButton disabled={isSubmitting} onClick={onCancel} />
        <Button type="submit" isPending={isSubmitting} data-tour="vehicle-save">
          {vehicle ? 'Save changes' : 'Register vehicle'}
        </Button>
      </DialogFooter>
      <UnsavedChanges when={isDirty} />
    </form>
  );
}

/**
 * Hidden tabs stay mounted so their uploads, values, and errors survive. All
 * tabs share one grid cell, so the body keeps the tallest tab's height and the
 * Dialog doesn't resize when switching; `invisible` also drops the hidden ones
 * from focus and the accessibility tree.
 */
function TabContent({
  value,
  isActive,
  children,
}: {
  value: FormTab;
  isActive: boolean;
  children: ReactNode;
}) {
  return (
    <TabsContent
      value={value}
      forceMount
      data-tour={isActive ? 'vehicle-fields' : undefined}
      className="col-start-1 row-start-1 grid content-start gap-8 data-[state=inactive]:invisible"
    >
      {children}
    </TabsContent>
  );
}

function VehicleFields({ form, vehicle }: { form: Form; vehicle?: Vehicle }) {
  const ownership = useWatch({ control: form.control, name: 'ownership' });
  return (
    <>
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
        {/* BR-40: an older Personal vehicle that has it on can still turn it off. */}
        {(ownership === 'COMPANY' || vehicle?.hasTopLoad) && (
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
        )}
      </FormSection>
      {ownership === 'COMPANY' ? (
        <CompanySection form={form} vehicle={vehicle} />
      ) : (
        <OwnerSection form={form} vehicle={vehicle} />
      )}
    </>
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
  const hint = 'Use ' + TEXT_LIMITS[name] + ' characters or fewer.';
  return (
    <FormField
      id={name}
      label={label}
      optional={optional}
      error={error}
      hint={hint}
    >
      <Input
        id={name}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy(name, {
          error,
          hint: error ? undefined : hint,
        })}
        className={className}
        placeholder={PLACEHOLDERS[name]}
        {...form.register(name, {
          setValueAs: (value: string) =>
            uppercase ? value.toUpperCase() : value,
        })}
      />
    </FormField>
  );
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
