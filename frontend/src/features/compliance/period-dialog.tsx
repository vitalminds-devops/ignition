'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  CancelButton,
  UnsavedChanges,
} from '@/components/forms/unsaved-changes';
import { DatePicker } from '@/components/forms/date-picker';
import { FileUploadField } from '@/components/forms/file-upload-field';
import { showFormError } from '@/components/forms/form-errors';
import { describedBy, FormField } from '@/components/forms/form-field';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/page-states';
import { Skeleton } from '@/components/ui/skeleton';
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
import {
  manilaToday,
  parseCalendarDay,
  shiftCalendarDay,
} from '@/lib/formatters';
import {
  complianceKeys,
  complianceTypeLabels,
  latestActivePeriod,
} from './api';
import type { CompliancePeriod, ComplianceType } from './api';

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
  const startDate = latestEnd ? shiftCalendarDay(latestEnd, 1) : today;
  if (!startDate) return { startDate: '', endDate: '' };
  const end = parseCalendarDay(startDate);
  if (!end) return { startDate: '', endDate: '' };
  end.setUTCFullYear(end.getUTCFullYear() + 1);
  end.setUTCDate(end.getUTCDate() - 1);
  if (end.getUTCFullYear() > 9999) return { startDate: '', endDate: '' };
  return { startDate, endDate: end.toISOString().slice(0, 10) };
}

const periodDay = z
  .string()
  .refine(
    (day) => !!parseCalendarDay(day),
    'Enter a date from year 0001 through 9999 (YYYY-MM-DD).',
  );
export const periodFormSchema = z
  .strictObject({
    referenceNumber: z
      .string()
      .trim()
      .min(1, 'Enter the number.')
      .max(50, 'Use 50 characters or fewer.'),
    startDate: periodDay,
    endDate: periodDay,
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

/** AC-09.5, AC-46.1: registration takes the OR and the CR; insurance and top load keep one document. */
function documentFields(
  type: ComplianceType,
  period?: CompliancePeriod,
): { name: 'documentFileId' | 'crDocumentFileId'; label: string }[] {
  if (type !== 'REGISTRATION')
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

// Placeholders are samples in the shape the office copies from the OR/CR, policy, or top load papers.
const REFERENCE = {
  REGISTRATION: {
    label: 'Registration number',
    placeholder: '123456789',
    source: 'Copy it from the OR/CR.',
    upload:
      'Upload the OR and the CR as separate files, each a PDF, JPG, or PNG up to 5 MB.',
  },
  INSURANCE: {
    label: 'Policy number',
    placeholder: 'PC-2026-001234',
    source: 'Copy it from the insurance policy.',
    upload: 'Upload the policy as a PDF, JPG, or PNG up to 5 MB.',
  },
  TOP_LOAD: {
    label: 'Reference number',
    placeholder: 'TL-2026-0001',
    source: 'Copy it from the top load papers.',
    upload: 'Upload the top load papers as a PDF, JPG, or PNG up to 5 MB.',
  },
} as const satisfies Record<ComplianceType, Record<string, string>>;

function referenceLabel(type: ComplianceType): string {
  return REFERENCE[type].label;
}

function referencePlaceholder(type: ComplianceType): string {
  return REFERENCE[type].placeholder;
}

function addPeriodSteps(type: ComplianceType): TutorialStep[] {
  return [
    {
      target: 'period-number',
      title: 'Enter the ' + referenceLabel(type).toLowerCase(),
      body: REFERENCE[type].source,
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
      body: REFERENCE[type].upload,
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

/** Add or correct a registration, insurance, or top load period (§4.6). */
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
        {open &&
          (period ? (
            <PeriodForm
              vehicleId={vehicleId}
              type={type}
              periods={periods}
              period={period}
              csrfToken={csrfToken}
              onDone={() => setOpen(false)}
            />
          ) : (
            <RenewalPeriodForm
              vehicleId={vehicleId}
              type={type}
              csrfToken={csrfToken}
              onDone={() => setOpen(false)}
            />
          ))}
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

export function RenewalPeriodForm(
  props: Omit<PeriodFormProps, 'period' | 'periods'>,
) {
  return (
    <LatestPeriodForm key={`${props.vehicleId}:${props.type}`} {...props} />
  );
}

function LatestPeriodForm(props: Omit<PeriodFormProps, 'period' | 'periods'>) {
  const { vehicleId, type } = props;
  const query = useQuery({
    queryKey: complianceKeys.latestPeriod(vehicleId, type),
    queryFn: ({ signal }) => latestActivePeriod(vehicleId, type, signal),
    retry: false,
    refetchOnMount: 'always',
  });
  const [initial, setInitial] = useState<CompliancePeriod[]>();
  if (!initial && query.isSuccess && query.isFetchedAfterMount) {
    setInitial(query.data ? [query.data] : []);
  }
  if (initial) return <PeriodForm {...props} periods={initial} />;
  if (query.isError) return <ErrorState retry={() => void query.refetch()} />;
  return <Skeleton aria-label="Loading periods" className="m-6 h-40" />;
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
  const dates = period
    ? { startDate: period.startDate, endDate: period.endDate }
    : renewalDates(periods, type);
  const [typeDates] = useState(!dates.startDate || !dates.endDate);
  const form = useForm<PeriodFormValues>({
    resolver: zodResolver(periodFormSchema),
    defaultValues: {
      referenceNumber: period?.referenceNumber ?? '',
      ...dates,
      documentFileId: '',
      crDocumentFileId: '',
      isEdit: Boolean(period),
      isRegistration: type === 'REGISTRATION',
      isCrRequired: type === 'REGISTRATION' && !period?.crDocument,
    },
  });
  const { errors, isSubmitting, isDirty, dirtyFields } = form.formState;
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
        queryClient.invalidateQueries({
          queryKey: complianceKeys.latestPeriods(vehicleId),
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
          hint="Use 50 characters or fewer."
        >
          <Input
            id="referenceNumber"
            data-tour="period-number"
            placeholder={referencePlaceholder(type)}
            aria-invalid={Boolean(errors.referenceNumber)}
            aria-describedby={describedBy('referenceNumber', {
              error: errors.referenceNumber?.message,
              hint: errors.referenceNumber
                ? undefined
                : 'Use 50 characters or fewer.',
            })}
            {...form.register('referenceNumber')}
          />
        </FormField>
        {typeDates && (
          <Alert>
            <AlertDescription>
              The next renewal falls outside years 0001 through 9999. Enter both
              dates from the document.
            </AlertDescription>
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2" data-tour="period-dates">
          {(['startDate', 'endDate'] as const).map((name) => {
            const label = name === 'startDate' ? 'Start date' : 'End date';
            return (
              <Controller
                key={name}
                name={name}
                control={form.control}
                render={({ field, fieldState }) =>
                  typeDates ? (
                    <FormField
                      id={name}
                      label={label}
                      error={fieldState.error?.message}
                    >
                      <Input
                        {...field}
                        id={name}
                        placeholder="YYYY-MM-DD"
                        aria-invalid={!!fieldState.error}
                        aria-describedby={describedBy(name, {
                          error: fieldState.error?.message,
                        })}
                      />
                    </FormField>
                  ) : (
                    <DatePicker
                      label={label}
                      value={field.value}
                      ref={field.ref}
                      onChange={(value) => field.onChange(value ?? '')}
                      error={fieldState.error?.message}
                    />
                  )
                }
              />
            );
          })}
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
        <CancelButton onClick={onDone} disabled={isSubmitting} />
        <Button
          type="submit"
          data-tour="period-save"
          isPending={isSubmitting}
          disabled={uploads > 0}
        >
          {period ? 'Save period' : 'Add period'}
        </Button>
      </DialogFooter>
      <UnsavedChanges when={isDirty} />
    </form>
  );
}
