'use client';

import { useId } from 'react';
import type { Ref } from 'react';
import { DatePicker } from '@/components/forms/date-picker';
import { FormField, FormSection } from '@/components/forms/form-field';
import { EARLIEST_WORK_DAY, manilaDateTimeOccurrences } from '@/lib/formatters';
import { useManilaToday } from '@/lib/use-manila-today';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const HOURS = Array.from({ length: 24 }, (_, hour) => ({
  value: String(hour).padStart(2, '0'),
  label: `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`,
}));
const MINUTES = Array.from({ length: 60 }, (_, minute) => {
  const value = String(minute).padStart(2, '0');
  return { value, label: value };
});

export function TripStartedAtField({
  value,
  onChange,
  onBlur,
  offset,
  onOffsetChange,
  error,
  ref,
}: {
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  offset: string;
  onOffsetChange: (offset: string) => void;
  error?: string;
  ref?: Ref<HTMLButtonElement>;
}) {
  const id = useId();
  const today = useManilaToday();
  const occurrences = manilaDateTimeOccurrences(value);
  const [date, time = ''] = value.split('T');
  const [hour = '', minute = ''] = time.split(':');
  const timeFields = [
    {
      label: 'Hour',
      value: hour,
      options: HOURS,
      onChange: (next: string) => onChange(`${date}T${next}:${minute}`),
    },
    {
      label: 'Minute',
      value: minute,
      options: MINUTES,
      onChange: (next: string) => onChange(`${date}T${hour}:${next}`),
    },
  ];

  return (
    <FormSection title="Trip start (Manila time)" data-tour="trip-step">
      <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,0.8fr)]">
        <div className="col-span-2 sm:col-span-1">
          <DatePicker
            label="Date"
            value={date}
            required
            min={EARLIEST_WORK_DAY}
            max={today}
            ref={ref}
            error={error}
            onBlur={onBlur}
            onChange={(next) => onChange(`${next ?? ''}T${time}`)}
          />
        </div>
        {timeFields.map((field) => {
          const fieldId = `${id}-${field.label}`;
          return (
            <FormField key={field.label} id={fieldId} label={field.label}>
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id={fieldId} className="w-full" onBlur={onBlur}>
                  <SelectValue placeholder="Choose" />
                </SelectTrigger>
                <SelectContent
                  position="popper"
                  align="start"
                  className="max-h-[min(16rem,var(--radix-select-content-available-height))] [&_[data-radix-select-viewport]]:h-auto"
                >
                  {field.options.map(({ value, label }) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
          );
        })}
      </div>
      {occurrences.length > 1 && (
        <FormField
          id={id + '-offset'}
          label="UTC offset"
          hint="This time occurred twice in Manila. Choose the offset."
        >
          <Select value={offset} onValueChange={onOffsetChange}>
            <SelectTrigger id={id + '-offset'}>
              <SelectValue placeholder="Choose an offset" />
            </SelectTrigger>
            <SelectContent>
              {occurrences.map(({ instant, offset }) => (
                <SelectItem key={instant} value={offset}>
                  {offset}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
      )}
    </FormSection>
  );
}
