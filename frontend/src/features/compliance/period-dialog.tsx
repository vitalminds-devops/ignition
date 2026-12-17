'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { DatePicker } from '@/components/forms/date-picker';
import { FileUploadField } from '@/components/forms/file-upload-field';
import { showFormError } from '@/components/forms/form-errors';
import { describedBy, FormField } from '@/components/forms/form-field';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import type { TutorialStep } from '@/features/tutorials/tutorial-model';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { vehicleKeys } from '@/features/vehicles/api';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { manilaToday } from '@/lib/formatters';
import { complianceKeys, complianceTypeLabels } from './api';
import type { CompliancePeriod, ComplianceType } from './api';

const DAY_MS = 86_400_000;

export function addDays(day: string, days: number): string {
  return new Date(Date.parse(day + 'T00:00:00Z') + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/** §4.6 defaults: start the day after the latest end (renewal), end one year later less a day. */
export function renewalDates(
  periods: Pick<CompliancePeriod, 'type' | 'status' | 'endDate'>[],
  type: ComplianceType,
  today = manilaToday(),
): { startDate: string; endDate: string } {
  const latestEnd = periods
    .filter((period) => period.type === type && period.status === 'ACTIVE')
    .map((period) => period.endDate)
    .sort()
    .at(-1);
  const startDate = latestEnd ? addDays(latestEnd, 1) : today;
  const nextYear =
    String(Number(startDate.slice(0, 4)) + 1) + startDate.slice(4);
  return { startDate, endDate: addDays(nextYear, -1) };
}

export const periodFormSchema = z
  .strictObject({
    referenceNumber: z
      .string()
      .trim()
      .min(1, 'Enter the number.')
      .max(50, 'Use 50 characters or fewer.'),
    startDate: z.string().min(1, 'Choose the start date.'),
    endDate: z.string().min(1, 'Choose the end date.'),
    documentFileId: z.string(),
    crDocumentFileId: z.string(),
    isEdit: z.boolean(),
    isRegistration: z.boolean(),
    isCrRequired: z.boolean(),
  })
  .refine(
    ({ startDate, endDate }) => !startDate || !endDate || endDate > startDate,
    {
      path: ['endDate'],
      error: 'End date must be after the start date',
    },
  )
  .superRefine((values, ctx) => {
    if (!values.isEdit && !values.documentFileId)
      ctx.addIssue({
        code: 'custom',
        path: ['documentFileId'],
        message: values.isRegistration
          ? 'Attach the OR.'
          : 'Attach the document.',
      });
    // AC-09.5: also asked for when editing a period saved before the OR and CR split.
    if (values.isCrRequired && !values.crDocumentFileId)
      ctx.addIssue({
        code: 'custom',
        path: ['crDocumentFileId'],
        message: 'Attach the CR.',
      });
  });

type PeriodFormValues = z.infer<typeof periodFormSchema>;
const FIELDS = [
  'referenceNumber',
  'startDate',
  'endDate',
  'documentFileId',
  'crDocumentFileId',
] as const;

/** AC-09.5: registration takes the OR and the CR; insurance keeps one document. */
function documentFields(
  type: ComplianceType,
  period?: CompliancePeriod,
): { name: 'documentFileId' | 'crDocumentFileId'; label: string }[] {
  if (type === 'INSURANCE')
    return [
      {
        name: 'documentFileId',
        label: period ? 'Replace document (optional)' : 'Document',
      },
    ];
  return [
    { name: 'documentFileId', label: period ? 'Replace OR (optional)' : 'OR' },
    {
      name: 'crDocumentFileId',
      label: period?.crDocument ? 'Replace CR (optional)' : 'CR',
    },
  ];
}

function referenceLabel(type: ComplianceType): string {
  return type === 'REGISTRATION' ? 'Registration number' : 'Policy number';
}

/** A sample value in the shape the office copies from the OR/CR or policy. */
function referencePlaceholder(type: ComplianceType): string {
  return type === 'REGISTRATION' ? '123456789' : 'PC-2026-001234';
}

function addPeriodSteps(type: ComplianceType): TutorialStep[] {
  return [
    {
      target: 'period-number',
      title: 'Enter the ' + referenceLabel(type).toLowerCase(),
      body:
        type === 'REGISTRATION'
          ? 'Copy it from the OR/CR.'
          : 'Copy it from the insurance policy.',
    },
    {
      target: 'period-dates',
      title: 'Check the coverage dates',
      body: 'A renewal starts the day after the latest period ends and runs for one year. Change them to match the document.',
    },
    {
      target: 'period-document',
      title:
        type === 'REGISTRATION'
          ? 'Attach the OR and the CR'
          : 'Attach the document',
      body:
        type === 'REGISTRATION'
          ? 'Upload the OR and the CR as separate files, each a PDF, JPG, or PNG up to 5 MB.'
          : 'Upload the policy as a PDF, JPG, or PNG up to 5 MB.',
    },
    {
      target: 'period-save',
      title: 'Add the period',
      body: 'The vehicle’s compliance updates as soon as it saves.',
    },
  ];
}

const EDIT_PERIOD_STEPS: TutorialStep[] = [
  {
    target: 'period-number',
    title: 'Correct the number',
    body: 'Every correction is recorded in the vehicle history.',
  },
  {
    target: 'period-dates',
    title: 'Correct the dates',
    body: 'Periods of the same type can’t overlap.',
  },
  {
    target: 'period-document',
    title: 'Replace a document if needed',
    body: 'Leave a file empty to keep the current one. A registration period without a CR needs one. A replaced file stays in the history.',
  },
  {
    target: 'period-save',
    title: 'Save the period',
    body: 'Only the fields you changed are saved.',
  },
];

/** Add or correct a registration or insurance period (§4.6). */
export function PeriodDialog({
  vehicleId,
  type,
  periods,
  period,
  csrfToken,
  trigger,
}: {
  vehicleId: string;
  type: ComplianceType;
  periods: CompliancePeriod[];
  period?: CompliancePeriod;
  csrfToken: string;
  trigger: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        {open && (
          <PeriodForm
            vehicleId={vehicleId}
            type={type}
            periods={periods}
            period={period}
            csrfToken={csrfToken}
            onDone={() => setOpen(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

interface PeriodFormProps {
  vehicleId: string;
  type: ComplianceType;
  periods: CompliancePeriod[];
  period?: CompliancePeriod;
  csrfToken: string;
  onDone: () => void;
}

export function PeriodForm(props: PeriodFormProps) {
  const { vehicleId, period, type } = props;
  return (
    <PeriodFormFields
      key={`${vehicleId}:${period?.id ?? 'new'}:${type}`}
      {...props}
    />
  );
}

function PeriodFormFields({
  vehicleId,
  type,
  periods,
  period,
  csrfToken,
  onDone,
}: PeriodFormProps) {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState('');
  // Counts uploads in flight, since registration has two upload fields.
  const [uploads, setUploads] = useState(0);
  const form = useForm<PeriodFormValues>({
    resolver: zodResolver(periodFormSchema),
    defaultValues: {
      referenceNumber: period?.referenceNumber ?? '',
      ...(period
        ? { startDate: period.startDate, endDate: period.endDate }
        : renewalDates(periods, type)),
      documentFileId: '',
      crDocumentFileId: '',
      isEdit: Boolean(period),
      isRegistration: type === 'REGISTRATION',
      isCrRequired: type === 'REGISTRATION' && !period?.crDocument,
    },
  });
  const { errors, isSubmitting, dirtyFields } = form.formState;
  const label = complianceTypeLabels[type].toLowerCase();
  const tutorialId = period
    ? 'action:compliance-period.edit'
    : 'action:compliance-period.add';
  useTutorial({
    id: tutorialId,
    label: period ? 'Edit period' : 'Add period',
    steps: period ? EDIT_PERIOD_STEPS : addPeriodSteps(type),
  });

  async function submit(values: PeriodFormValues): Promise<void> {
    setMessage('');
    const fields = Object.fromEntries(
      FIELDS.filter(
        (field) => values[field] && (!period || dirtyFields[field]),
      ).map((field) => [field, values[field]]),
    );
    try {
      await getBrowserApi().request<CompliancePeriod>(
        period
          ? '/compliance-periods/' + encodeURIComponent(period.id)
          : `/vehicles/${encodeURIComponent(vehicleId)}/compliance-periods`,
        {
          method: period ? 'PATCH' : 'POST',
          csrfToken,
          json: period ? fields : { type, ...fields },
        },
      );
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: complianceKeys.periods(vehicleId),
        }),
        queryClient.invalidateQueries({ queryKey: complianceKeys.boards }),
        queryClient.invalidateQueries({
          queryKey: vehicleKeys.detail(vehicleId),
        }),
        queryClient.invalidateQueries({ queryKey: vehicleKeys.lists }),
      ]);
      toast.success(
        period ? 'Period saved' : complianceTypeLabels[type] + ' period added',
      );
      onDone();
    } catch (error) {
      if (error instanceof ApiError && !error.details.length)
        setMessage(error.message);
      else showFormError(error, FIELDS, form.setError);
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void form.handleSubmit(submit)(event)}
      className="contents"
    >
      <DialogHeader>
        <DialogTitle>
          {period ? 'Edit ' + label + ' period' : 'Add ' + label + ' period'}
        </DialogTitle>
        <DialogDescription>
          {period
            ? 'Corrections are recorded in the vehicle history, and the old document is kept.'
            : 'The vehicle’s compliance updates as soon as the period is saved.'}
        </DialogDescription>
        <TutorialReplayLink id={tutorialId} className="-ml-3 self-start" />
      </DialogHeader>
      <DialogBody className="gap-4">
        {message && (
          <Alert variant="destructive">
            <AlertDescription>{message}</AlertDescription>
          </Alert>
        )}
        <FormField
          id="referenceNumber"
          label={referenceLabel(type)}
          error={errors.referenceNumber?.message}
        >
          <Input
            id="referenceNumber"
            data-tour="period-number"
            placeholder={referencePlaceholder(type)}
            aria-invalid={Boolean(errors.referenceNumber)}
            aria-describedby={describedBy('referenceNumber', {
              error: errors.referenceNumber?.message,
            })}
            {...form.register('referenceNumber')}
          />
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2" data-tour="period-dates">
          <Controller
            name="startDate"
            control={form.control}
            render={({ field, fieldState }) => (
              <DatePicker
                label="Start date"
                value={field.value}
                onChange={(value) => field.onChange(value ?? '')}
                error={fieldState.error?.message}
              />
            )}
          />
          <Controller
            name="endDate"
            control={form.control}
            render={({ field, fieldState }) => (
              <DatePicker
                label="End date"
                value={field.value}
                onChange={(value) => field.onChange(value ?? '')}
                error={fieldState.error?.message}
              />
            )}
          />
        </div>
        <div className="grid gap-4" data-tour="period-document">
          {documentFields(type, period).map(({ name, label }) => (
            <Controller
              key={name}
              name={name}
              control={form.control}
              render={({ field, fieldState }) => (
                <FileUploadField
                  category="COMPLIANCE_DOCUMENT"
                  complianceType={type}
                  label={label}
                  csrfToken={csrfToken}
                  value={field.value || null}
                  onChange={(value) => field.onChange(value ?? '')}
                  onPendingChange={(pending) =>
                    setUploads((count) => count + (pending ? 1 : -1))
                  }
                  error={fieldState.error?.message}
                />
              )}
            />
          ))}
        </div>
      </DialogBody>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onDone}
          disabled={isSubmitting}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          data-tour="period-save"
          isPending={isSubmitting}
          disabled={uploads > 0}
        >
          {period ? 'Save period' : 'Add period'}
        </Button>
      </DialogFooter>
    </form>
  );
}
