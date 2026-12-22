'use client';

import { tz } from '@date-fns/tz';
import { useMutation, useQuery } from '@tanstack/react-query';
import { endOfMonth, startOfMonth, subMonths } from 'date-fns';
import { Download, LoaderCircle, TableProperties } from 'lucide-react';
import { useState } from 'react';
import { Combobox } from '@/components/forms/combobox';
import { DatePicker } from '@/components/forms/date-picker';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { allOptions } from '@/features/spare-parts/api';
import type { Vehicle } from '@/features/vehicles/api';
import {
  ApiError,
  downloadFromBrowserApi,
  getBrowserApi,
} from '@/lib/api-client';
import { MANILA_TIME_ZONE, manilaToday } from '@/lib/formatters';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { useGuardedAction } from '@/features/tutorials/use-guarded-action';
import { ReportPreview } from './report-preview';
import type { ReportPreviewData } from './report-preview';
import { reportLabels } from './report-types';
import type { ReportType } from './report-types';

type Choice = Pick<Vehicle, 'id' | 'plateNumber'>;
const xlsxType =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const REPORTS_TUTORIAL = [
  {
    target: 'reports-criteria',
    title: 'Choose a report',
    body: 'Pick the report type, its From and To dates, and a vehicle when the report needs one.',
  },
  {
    target: 'reports-presets',
    title: 'Use a preset period',
    body: 'Fill the dates with this month or last month in one step.',
  },
  {
    target: 'reports-run',
    title: 'Preview or download',
    body: 'Preview the report here, or download it as an Excel file.',
  },
];

export function Reports({ reportTypes }: { reportTypes: ReportType[] }) {
  useTutorial({
    id: 'page:reports',
    label: 'This page',
    steps: REPORTS_TUTORIAL,
  });
  const [type, setType] = useState<ReportType | ''>('');
  const [vehicleId, setVehicleId] = useState('');
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const vehicles = useQuery({
    queryKey: ['reports', 'vehicle-options'],
    queryFn: async ({ signal }) => {
      const [company, personal] = await Promise.all([
        allOptions<Choice>('/vehicles', { ownership: 'COMPANY' }, signal),
        allOptions<Choice>('/vehicles', { ownership: 'PERSONAL' }, signal),
      ]);
      return [...company, ...personal].sort((a, b) =>
        a.plateNumber.localeCompare(b.plateNumber),
      );
    },
  });
  const required = type === 'vehicle-summary';
  const ready = Boolean(type) && (!required || Boolean(vehicleId));
  const canDownload = ready && !pending;
  const params = new URLSearchParams();
  if (vehicleId) params.set('vehicleId', vehicleId);
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  const suffix = params.size ? `?${params}` : '';
  const previewPath = `/reports/${type}/preview${suffix}`;
  const preview = useMutation({
    mutationFn: (path: string) =>
      getBrowserApi().request<ReportPreviewData>(path),
  });
  const currentPreview = preview.variables === previewPath;
  const previewing = currentPreview && preview.isPending;

  function setMonth(previous: boolean) {
    const start = startOfMonth(new Date(), { in: tz(MANILA_TIME_ZONE) });
    const month = previous ? subMonths(start, 1) : start;
    setFrom(manilaToday(month));
    setTo(manilaToday(endOfMonth(month)));
    setDownloadError('');
  }

  async function download() {
    if (!canDownload) return;
    setPending(true);
    setDownloadError('');
    try {
      const file = await downloadFromBrowserApi(`/reports/${type}${suffix}`);
      if (file.type !== xlsxType)
        throw new Error('Unexpected report content type');
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = type + '.xlsx';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setDownloadError(
        cause instanceof ApiError && cause.code === 'REPORT_TOO_LARGE'
          ? 'Too many rows. Narrow the date range.'
          : cause instanceof ApiError && cause.code !== 'INVALID_RESPONSE'
            ? cause.message
            : 'Could not download the report. Try again.',
      );
    } finally {
      setPending(false);
    }
  }
  const downloadTipBody = ready
    ? 'Saves this report for the chosen dates as an Excel file (.xlsx). Preview report shows it here instead.'
    : 'Choose a report type and a vehicle if the report requires one. Then select Download .xlsx.';
  const guardedDownload = useGuardedAction(
    {
      id: 'action:report.export',
      label: 'Download report',
      canContinueOnReplay: canDownload,
      steps: [
        {
          target: 'report-download',
          title: 'Download the report',
          body: pending
            ? 'Wait for the current download to finish.'
            : downloadTipBody,
        },
      ],
    },
    () => void download(),
  );

  return (
    <section className="min-w-0 space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Reports</h1>
      <Card className="py-4 shadow-none">
        <CardContent className="px-4 sm:px-5">
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (ready && !previewing) preview.mutate(previewPath);
            }}
          >
            <div
              className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-[1.5fr_1fr_1fr_1.25fr]"
              data-tour="reports-criteria"
            >
              <Combobox
                label="Report type"
                options={reportTypes.map((value) => ({
                  value,
                  label: reportLabels[value],
                }))}
                value={type}
                onChange={(value) => {
                  setType(value as ReportType);
                  setDownloadError('');
                }}
                disabled={pending}
              />
              <DatePicker
                label="From"
                value={from}
                max={to ?? undefined}
                onChange={(value) => {
                  setFrom(value);
                  setDownloadError('');
                }}
                disabled={pending}
              />
              <DatePicker
                label="To"
                value={to}
                min={from ?? undefined}
                onChange={(value) => {
                  setTo(value);
                  setDownloadError('');
                }}
                disabled={pending}
              />
              <Combobox
                label="Vehicle"
                options={[
                  ...(!required
                    ? [{ value: 'all', label: 'All vehicles' }]
                    : []),
                  ...(vehicles.data ?? []).map(({ id, plateNumber }) => ({
                    value: id,
                    label: plateNumber,
                  })),
                ]}
                value={vehicleId || (required ? '' : 'all')}
                onChange={(value) => {
                  setVehicleId(value === 'all' ? '' : value);
                  setDownloadError('');
                }}
                optional={!required}
                disabled={pending || vehicles.isPending || vehicles.isError}
              />
            </div>
            {vehicles.isError && (
              <div className="flex flex-wrap items-center gap-2">
                <p role="alert" className="text-sm text-danger">
                  Could not load vehicles.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void vehicles.refetch()}
                >
                  Try again
                </Button>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
              <div
                role="group"
                aria-label="Date presets"
                data-tour="reports-presets"
                className="flex flex-wrap items-center gap-2"
              >
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={() => setMonth(false)}
                >
                  This month
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={() => setMonth(true)}
                >
                  Last month
                </Button>
                {(from || to) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => {
                      setFrom(null);
                      setTo(null);
                      setDownloadError('');
                    }}
                  >
                    Clear dates
                  </Button>
                )}
              </div>
              <div
                className="flex flex-wrap items-center gap-2"
                data-tour="reports-run"
              >
                <Button
                  type="button"
                  variant="outline"
                  disabled={!canDownload}
                  data-tour="report-download"
                  onClick={guardedDownload}
                >
                  {pending ? (
                    <LoaderCircle aria-hidden className="animate-spin" />
                  ) : (
                    <Download aria-hidden />
                  )}
                  {pending ? 'Downloading…' : 'Download .xlsx'}
                </Button>
                <Button type="submit" disabled={!ready || previewing}>
                  <TableProperties aria-hidden />
                  Preview report
                </Button>
              </div>
            </div>
            {downloadError && (
              <p role="alert" className="text-sm text-danger">
                {downloadError}
              </p>
            )}
          </form>
        </CardContent>
      </Card>
      <section
        aria-labelledby="report-preview-heading"
        className="min-w-0 space-y-3"
      >
        <h2
          id="report-preview-heading"
          className="text-xl font-semibold tracking-tight"
        >
          {currentPreview && preview.isSuccess && type
            ? reportLabels[type]
            : 'Report preview'}
        </h2>
        {previewing ? (
          <div role="status" className="space-y-2">
            <span className="sr-only">Loading report preview</span>
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : currentPreview && preview.isError ? (
          <p role="alert" className="text-sm text-danger">
            {preview.error instanceof ApiError &&
            preview.error.code !== 'INVALID_RESPONSE'
              ? preview.error.message
              : 'Could not load the report preview. Try again.'}
          </p>
        ) : currentPreview && preview.isSuccess ? (
          <ReportPreview key={previewPath} data={preview.data} />
        ) : (
          <p
            role="status"
            className="rounded-lg border bg-fill/50 p-4 text-sm text-muted-foreground"
          >
            {required && !vehicleId
              ? 'Select a vehicle to preview the vehicle summary.'
              : preview.variables && type
                ? 'Filters changed. Preview the report again.'
                : 'Choose a report and select Preview report to see a sample.'}
          </p>
        )}
      </section>
    </section>
  );
}
