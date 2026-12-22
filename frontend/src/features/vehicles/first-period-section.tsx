'use client';

import { Controller, useWatch } from 'react-hook-form';
import type { UseFormReturn } from 'react-hook-form';
import { DatePicker } from '@/components/forms/date-picker';
import { FileUploadField } from '@/components/forms/file-upload-field';
import {
  describedBy,
  FormField,
  FormSection,
  SwitchField,
} from '@/components/forms/form-field';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import type { FIRST_PERIOD_TYPES, VehicleFormValues } from './schemas';

type FirstPeriodType = (typeof FIRST_PERIOD_TYPES)[number];
const LABELS = {
  REGISTRATION: {
    title: 'First registration',
    reference: 'Registration number',
    placeholder: '123456789',
    // AC-09.5: the OR and the CR are separate uploads.
    documents: [
      { field: 'documentFileId', label: 'OR' },
      { field: 'crDocumentFileId', label: 'CR' },
    ],
  },
  INSURANCE: {
    title: 'First insurance',
    reference: 'Policy number',
    placeholder: 'PC-2026-001234',
    documents: [{ field: 'documentFileId', label: 'Document' }],
  },
  TOP_LOAD: {
    title: 'First top load',
    reference: 'Reference number',
    placeholder: 'TL-2026-0001',
    documents: [{ field: 'documentFileId', label: 'Document' }],
  },
} as const;

/** §4.3: an optional first period, saved with the new vehicle or not at all (AC-04.4). */
export function FirstPeriodSection({
  form,
  type,
  csrfToken,
}: {
  form: UseFormReturn<VehicleFormValues>;
  type: FirstPeriodType;
  csrfToken: string;
}) {
  const base = `firstPeriods.${type}` as const;
  const include = useWatch({ control: form.control, name: `${base}.include` });
  const errors = form.formState.errors.firstPeriods?.[type];
  const labels = LABELS[type];
  const referenceId = `first-${type}-reference`;
  return (
    <FormSection title={labels.title}>
      <Controller
        name={`${base}.include`}
        control={form.control}
        render={({ field }) => (
          <SwitchField
            id={`first-${type}`}
            label={'Add the ' + labels.title.toLowerCase()}
            description="Optional. It is saved together with the vehicle."
          >
            <Switch
              id={`first-${type}`}
              checked={field.value}
              onCheckedChange={field.onChange}
              aria-describedby={`first-${type}-description`}
            />
          </SwitchField>
        )}
      />
      {include && (
        <>
          <FormField
            id={referenceId}
            label={labels.reference}
            hint="Use 50 characters or fewer."
            error={errors?.referenceNumber?.message}
          >
            <Input
              id={referenceId}
              placeholder={labels.placeholder}
              aria-invalid={Boolean(errors?.referenceNumber)}
              aria-describedby={describedBy(referenceId, {
                error: errors?.referenceNumber?.message,
                hint: errors?.referenceNumber
                  ? undefined
                  : 'Use 50 characters or fewer.',
              })}
              {...form.register(`${base}.referenceNumber`)}
            />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            {(['startDate', 'endDate'] as const).map((name) => (
              <Controller
                key={name}
                name={`${base}.${name}`}
                control={form.control}
                render={({ field, fieldState }) => (
                  <DatePicker
                    ref={field.ref}
                    label={name === 'startDate' ? 'Start date' : 'End date'}
                    value={field.value}
                    onChange={(value) => field.onChange(value ?? '')}
                    error={fieldState.error?.message}
                  />
                )}
              />
            ))}
          </div>
          {labels.documents.map(({ field: name, label }) => (
            <Controller
              key={name}
              name={`${base}.${name}`}
              control={form.control}
              render={({ field, fieldState }) => (
                <FileUploadField
                  category="COMPLIANCE_DOCUMENT"
                  complianceType={type}
                  label={label}
                  csrfToken={csrfToken}
                  value={field.value || null}
                  onChange={(value) => field.onChange(value ?? '')}
                  error={fieldState.error?.message}
                />
              )}
            />
          ))}
        </>
      )}
    </FormSection>
  );
}
