'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import type { FieldErrors, UseFormReturn } from 'react-hook-form';
import { toast } from 'sonner';
import {
  CancelButton,
  UnsavedChanges,
} from '@/components/forms/unsaved-changes';
import { DatePicker } from '@/components/forms/date-picker';
import { showFormError } from '@/components/forms/form-errors';
import { FileUploadField } from '@/components/forms/file-upload-field';
import {
  describedBy,
  FormField,
  FormSection,
} from '@/components/forms/form-field';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useLookupOptions } from '@/features/lookups/use-lookup-options';
import type { TutorialStep } from '@/features/tutorials/tutorial-model';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { getBrowserApi } from '@/lib/api-client';
import { useManilaToday } from '@/lib/use-manila-today';
import { driverKeys, driversPath, driverUrl, licenseTypeLabels } from './api';
import type { Driver, LicenseType } from './api';
import {
  driverFormSchema,
  latestBirthdate,
  LICENSE_FIELDS,
  PERSON_FIELDS,
} from './schemas';
import type { DriverFormInput, DriverFormValues } from './schemas';

type Form = UseFormReturn<DriverFormInput, unknown, DriverFormValues>;
type FormTab = 'person' | 'license';
type TextName = 'firstName' | 'middleName' | 'lastName' | 'licenseNumber';

const FIELDS = [...PERSON_FIELDS, ...LICENSE_FIELDS];
const NO_PARTNER = 'none';
const OLDEST_BIRTH_YEAR = 1940;
const CONTACT_HINT = '09XXXXXXXXX or +639XXXXXXXXX';
const PLACEHOLDERS: Record<TextName, string> = {
  firstName: 'Juan',
  middleName: 'Santos',
  lastName: 'Dela Cruz',
  licenseNumber: 'N01-23-456789',
};

function defaults(driver?: Driver): DriverFormInput {
  return {
    firstName: driver?.firstName ?? '',
    middleName: driver?.middleName ?? '',
    lastName: driver?.lastName ?? '',
    birthdate: driver?.birthdate ?? '',
    // Shown back in the local 09 format the office types (§4.7).
    contactNumber: driver?.contactNumber?.replace(/^\+63/, '0') ?? '',
    partnerId: driver?.partner?.id ?? '',
    licenseNumber: driver?.licenseNumber ?? '',
    licenseType: driver?.licenseType ?? '',
    licenseIssuedOn: driver?.licenseIssuedOn ?? '',
    licenseExpiresOn: driver?.licenseExpiresOn ?? '',
    licenseFrontFileId: driver?.licenseFront?.id ?? '',
    licenseBackFileId: driver?.licenseBack?.id ?? '',
  };
}

/** The request body sends only changed fields on edit and clears nullable fields with null. */
export function driverPayload(
  values: DriverFormValues,
  dirtyFields?: Partial<Record<keyof DriverFormValues, unknown>>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(values)
      .filter(
        ([key]) => !dirtyFields || dirtyFields[key as keyof DriverFormValues],
      )
      .map(([key, value]) => [
        key,
        (key === 'middleName' ||
          key === 'partnerId' ||
          key === 'licenseIssuedOn') &&
        value === ''
          ? null
          : value,
      ]),
  );
}

/** The tab holding the first invalid field, so a failed submit shows its error. */
export function tabWithError(errors: FieldErrors<DriverFormInput>): FormTab {
  return PERSON_FIELDS.some((field) => errors[field]) ? 'person' : 'license';
}

const TABS_STEP: TutorialStep = {
  target: 'driver-tabs',
  title: 'Fill in both tabs',
  body: 'Person holds the name, birthdate, and contact number. License holds the license details and photos of its front and back.',
};

const CREATE_DRIVER_STEPS: TutorialStep[] = [
  TABS_STEP,
  {
    target: 'driver-fields',
    title: 'Complete this tab',
    body: 'Fields not marked optional are required. What you enter stays when you switch tabs.',
  },
  {
    target: 'driver-save',
    title: 'Add the driver',
    body: 'Opens the new driver’s page, where you can assign a vehicle or create a login.',
  },
];

const EDIT_DRIVER_STEPS: TutorialStep[] = [
  TABS_STEP,
  {
    target: 'driver-fields',
    title: 'Change what’s wrong or out of date',
    body: 'A renewed license and its photos go in the License history on the driver’s page.',
  },
  {
    target: 'driver-save',
    title: 'Save the changes',
    body: 'Only the fields you changed are saved, and the driver’s history records them.',
  },
];

/**
 * §4.7: Person and License tabs for the New driver and Edit Dialogs. It
 * renders DialogBody and DialogFooter; the parent decides what happens after
 * a save (`onSaved`) and on `onCancel`.
 */
export function DriverForm({
  driver,
  csrfToken,
  onSaved,
  onCancel,
}: {
  driver?: Driver;
  csrfToken: string;
  onSaved: (saved: Driver) => void;
  onCancel: () => void;
}) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<FormTab>('person');
  const [focusField, setFocusField] = useState<{
    field: keyof DriverFormInput;
  }>();
  const [uploads, setUploads] = useState(0);
  const schema = useMemo(() => driverFormSchema(driver), [driver]);
  const form: Form = useForm<DriverFormInput, unknown, DriverFormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaults(driver),
  });
  const { isSubmitting, isDirty, dirtyFields } = form.formState;
  const { setFocus } = form;
  useEffect(() => {
    if (focusField) setFocus(focusField.field);
  }, [focusField, tab, setFocus]);
  useTutorial({
    id: driver ? 'action:driver.edit' : 'action:driver.create',
    label: driver ? 'Edit driver' : 'New driver',
    steps: driver ? EDIT_DRIVER_STEPS : CREATE_DRIVER_STEPS,
  });

  async function submit(values: DriverFormValues): Promise<void> {
    const json = driverPayload(values, driver ? dirtyFields : undefined);
    if (driver && values.licenseNumber === driver.licenseNumber.trim())
      delete json.licenseNumber;
    if (driver && !Object.keys(json).length) {
      onCancel();
      return;
    }
    try {
      const saved = await getBrowserApi().request<Driver>(
        driver ? driverUrl(driver.id) : driversPath,
        { method: driver ? 'PATCH' : 'POST', json, csrfToken },
      );
      queryClient.setQueryData(driverKeys.detail(saved.id), saved);
      void queryClient.invalidateQueries({ queryKey: driverKeys.lists });
      void queryClient.invalidateQueries({
        queryKey: driverKeys.history(saved.id),
      });
      toast.success(driver ? 'Driver saved' : 'Driver added');
      onSaved(saved);
    } catch (error) {
      showFormError(error, FIELDS, form.setError, (field) => {
        setTab(
          PERSON_FIELDS.some((name) => name === field) ? 'person' : 'license',
        );
        setFocusField({ field });
      });
    }
  }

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
      <Tabs
        value={tab}
        onValueChange={(value) => setTab(value as FormTab)}
        className="min-h-0 flex-1 gap-0"
      >
        <TabsList className="mx-6 mb-6 shrink-0" data-tour="driver-tabs">
          <TabsTrigger value="person">Person</TabsTrigger>
          <TabsTrigger value="license">License</TabsTrigger>
        </TabsList>
        <DialogBody className="grid">
          <TabContent value="person" isActive={tab === 'person'}>
            <PersonFields form={form} driver={driver} />
          </TabContent>
          <TabContent value="license" isActive={tab === 'license'}>
            <LicenseFields
              form={form}
              isEdit={Boolean(driver)}
              csrfToken={csrfToken}
              onUploadingChange={(pending) =>
                setUploads((count) => count + (pending ? 1 : -1))
              }
            />
          </TabContent>
        </DialogBody>
      </Tabs>
      <DialogFooter>
        <CancelButton disabled={isSubmitting} onClick={onCancel} />
        <Button
          type="submit"
          data-tour="driver-save"
          isPending={isSubmitting}
          disabled={uploads > 0}
        >
          {driver ? 'Save changes' : 'Add driver'}
        </Button>
      </DialogFooter>
      <UnsavedChanges when={isDirty} />
    </form>
  );
}

/**
 * Both tabs stay mounted in one grid cell, so uploads and values survive
 * switching and the Dialog keeps the taller tab's height. `invisible` drops
 * the hidden tab from focus and the accessibility tree.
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
      // The hidden tab still has a box, so only the shown one is a tutorial target.
      data-tour={isActive ? 'driver-fields' : undefined}
      className="col-start-1 row-start-1 grid content-start gap-8 data-[state=inactive]:invisible"
    >
      {children}
    </TabsContent>
  );
}

function PersonFields({ form, driver }: { form: Form; driver?: Driver }) {
  const partners = useLookupOptions('PARTNER', driver?.partner);
  const today = useManilaToday();
  const contactError = form.formState.errors.contactNumber?.message;
  return (
    <FormSection title="Person">
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField form={form} name="firstName" label="First name" />
        <TextField form={form} name="middleName" label="Middle name" optional />
        <TextField form={form} name="lastName" label="Last name" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Controller
          name="birthdate"
          control={form.control}
          render={({ field, fieldState }) => (
            <DatePicker
              label="Birthdate"
              ref={field.ref}
              value={field.value}
              onChange={(value) => field.onChange(value ?? '')}
              max={latestBirthdate(today)}
              yearRange={[
                OLDEST_BIRTH_YEAR,
                Number(latestBirthdate(today).slice(0, 4)),
              ]}
              error={fieldState.error?.message}
            />
          )}
        />
        <FormField
          id="contactNumber"
          label="Contact number"
          error={contactError}
          hint={CONTACT_HINT}
        >
          <Input
            id="contactNumber"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            placeholder="09171234567"
            aria-invalid={Boolean(contactError)}
            aria-describedby={describedBy('contactNumber', {
              error: contactError,
              hint: contactError ? undefined : CONTACT_HINT,
            })}
            {...form.register('contactNumber')}
          />
        </FormField>
      </div>
      <Controller
        name="partnerId"
        control={form.control}
        render={({ field, fieldState }) => {
          const error = fieldState.error?.message;
          return (
            <FormField
              id="partnerId"
              label="Partner"
              optional
              error={error}
              hint={partners.hint}
            >
              <Select
                value={field.value || NO_PARTNER}
                onValueChange={(value) =>
                  field.onChange(value === NO_PARTNER ? '' : value)
                }
                disabled={partners.isPending}
              >
                <SelectTrigger
                  id="partnerId"
                  ref={field.ref}
                  className="w-full sm:w-1/2"
                  aria-invalid={Boolean(error)}
                  aria-describedby={describedBy('partnerId', {
                    error,
                    hint: partners.hint,
                  })}
                >
                  <SelectValue placeholder="Choose a partner" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_PARTNER}>No partner</SelectItem>
                  {partners.options.map((option) => (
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
    </FormSection>
  );
}

function LicenseFields({
  form,
  isEdit,
  csrfToken,
  onUploadingChange,
}: {
  form: Form;
  isEdit: boolean;
  csrfToken: string;
  onUploadingChange: (pending: boolean) => void;
}) {
  const today = useManilaToday();
  const typeError = form.formState.errors.licenseType?.message;
  return (
    <FormSection title="License">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          form={form}
          name="licenseNumber"
          label="License number"
          className="font-mono uppercase"
        />
        <Controller
          name="licenseType"
          control={form.control}
          render={({ field }) => (
            <FormField id="licenseType" label="License type" error={typeError}>
              <RadioGroup
                id="licenseType"
                aria-label="License type"
                aria-invalid={Boolean(typeError)}
                aria-describedby={describedBy('licenseType', {
                  error: typeError,
                })}
                value={field.value}
                onValueChange={field.onChange}
                className="flex h-10 flex-wrap items-center gap-6"
              >
                {(Object.keys(licenseTypeLabels) as LicenseType[]).map(
                  (value) => (
                    <div key={value} className="flex items-center gap-2">
                      <RadioGroupItem
                        value={value}
                        id={'licenseType-' + value}
                      />
                      <Label htmlFor={'licenseType-' + value}>
                        {licenseTypeLabels[value]}
                      </Label>
                    </div>
                  ),
                )}
              </RadioGroup>
            </FormField>
          )}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {(
          [
            ['licenseIssuedOn', 'Issued on (optional)'],
            ['licenseExpiresOn', 'Expires on'],
          ] as const
        )
          // AC-47.5: an existing driver's expiry changes through the License history.
          .filter(([name]) => !isEdit || name !== 'licenseExpiresOn')
          .map(([name, label]) => (
            <Controller
              key={name}
              name={name}
              control={form.control}
              render={({ field, fieldState }) => (
                <DatePicker
                  label={label}
                  value={field.value}
                  onChange={(value) => field.onChange(value ?? '')}
                  max={name === 'licenseIssuedOn' ? today : undefined}
                  error={fieldState.error?.message}
                />
              )}
            />
          ))}
      </div>
      {isEdit ? (
        <p className="text-muted-foreground">
          Renew or correct the expiry and images in the License history.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {(
            [
              ['licenseFrontFileId', 'License front'],
              ['licenseBackFileId', 'License back'],
            ] as const
          ).map(([name, label]) => (
            <Controller
              key={name}
              name={name}
              control={form.control}
              render={({ field, fieldState }) => (
                <FileUploadField
                  category="LICENSE_IMAGE"
                  label={label}
                  csrfToken={csrfToken}
                  value={field.value || null}
                  onChange={(value) => field.onChange(value ?? '')}
                  onPendingChange={onUploadingChange}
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

function TextField({
  form,
  name,
  label,
  optional,
  className,
}: {
  form: Form;
  name: TextName;
  label: string;
  optional?: boolean;
  className?: string;
}) {
  const error = form.formState.errors[name]?.message;
  const hint =
    name === 'licenseNumber'
      ? 'Use 30 characters or fewer.'
      : 'Use 100 characters or fewer.';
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
        {...form.register(name)}
      />
    </FormField>
  );
}
