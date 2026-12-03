'use client';

import { useQuery } from '@tanstack/react-query';
import { Download, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import { Combobox } from '@/components/forms/combobox';
import { DatePicker } from '@/components/forms/date-picker';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { allOptions } from '@/features/spare-parts/api';
import type { Vehicle } from '@/features/vehicles/api';
import { ApiError, downloadFromBrowserApi } from '@/lib/api-client';
import { reportLabels } from './report-types';
import type { ReportType } from './report-types';

type Choice = Pick<Vehicle, 'id' | 'plateNumber'>;
const xlsxType =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function Reports({ reportTypes }: { reportTypes: ReportType[] }) {
  const [type, setType] = useState<ReportType | ''>('');
  const [vehicleId, setVehicleId] = useState('');
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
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

  async function download() {
    if (!type || pending || (required && !vehicleId)) return;
    setPending(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (vehicleId) params.set('vehicleId', vehicleId);
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      const file = await downloadFromBrowserApi(`/reports/${type}?${params}`);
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
      setError(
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

  return (
    <section className="max-w-3xl space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Reports</h1>
      <Card>
        <CardContent>
          <form
            className="space-y-5"
            onSubmit={(event) => {
              event.preventDefault();
              void download();
            }}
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
                setError('');
              }}
              disabled={pending}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <DatePicker
                label="From"
                value={from}
                max={to ?? undefined}
                onChange={setFrom}
                disabled={pending}
              />
              <DatePicker
                label="To"
                value={to}
                min={from ?? undefined}
                onChange={setTo}
                disabled={pending}
              />
            </div>
            <Combobox
              label="Vehicle"
              options={[
                ...(!required ? [{ value: 'all', label: 'All vehicles' }] : []),
                ...(vehicles.data ?? []).map(({ id, plateNumber }) => ({
                  value: id,
                  label: plateNumber,
                })),
              ]}
              value={vehicleId || (required ? '' : 'all')}
              onChange={(value) => setVehicleId(value === 'all' ? '' : value)}
              optional={!required}
              hint={required ? 'Required for the vehicle summary.' : undefined}
              disabled={pending || vehicles.isPending || vehicles.isError}
            />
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
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="submit"
                disabled={!type || pending || (required && !vehicleId)}
              >
                {pending ? (
                  <LoaderCircle aria-hidden className="animate-spin" />
                ) : (
                  <Download aria-hidden />
                )}
                {pending ? 'Downloading…' : 'Download .xlsx'}
              </Button>
              {(from || to) && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => {
                    setFrom(null);
                    setTo(null);
                  }}
                >
                  Clear dates
                </Button>
              )}
            </div>
            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
          </form>
        </CardContent>
      </Card>
    </section>
  );
}
