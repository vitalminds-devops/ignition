'use client';

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { CalendarDays } from 'lucide-react';
import { Calendar } from '@/components/ui/calendar';
import { useId, useState } from 'react';
import type { JSX, Ref } from 'react';
import { FormField } from './form-field';
import { Button } from '@/components/ui/button';
import {
  formatManilaDate,
  manilaToday,
  parseCalendarDay,
} from '@/lib/formatters';

export function DatePicker({
  label,
  value,
  onChange,
  onBlur,
  min,
  max,
  disabled,
  error,
  clearable,
  required = false,
  ref,
  yearRange,
}: {
  label: string;
  value?: string | null;
  onChange: (date: string | null) => void;
  onBlur?: () => void;
  min?: string;
  max?: string;
  disabled?: boolean;
  error?: string;
  clearable?: boolean;
  required?: boolean;
  ref?: Ref<HTMLButtonElement>;
  /** Overrides the default years offered in the calendar, e.g. for birthdates. */
  yearRange?: [number, number];
}): JSX.Element {
  const id = useId();
  const valueId = `${id}-value`;
  const [open, setOpen] = useState(false);
  const selected = value ? parseCalendarDay(value) : undefined;
  const minDate = min ? parseCalendarDay(min) : undefined;
  const maxDate = max ? parseCalendarDay(max) : undefined;
  const currentYear = Number(manilaToday().slice(0, 4));
  const referenceYear =
    (selected ?? minDate ?? maxDate)?.getUTCFullYear() ?? currentYear;
  const [firstYear, lastYear] = yearRange ?? [
    Math.min(currentYear - 100, referenceYear),
    Math.max(currentYear + 25, referenceYear),
  ];
  const startMonth =
    minDate ?? parseCalendarDay(`${String(firstYear).padStart(4, '0')}-01-01`);
  const endMonth =
    maxDate ?? parseCalendarDay(`${String(lastYear).padStart(4, '0')}-12-01`);
  return (
    <FormField id={id} label={label} error={error}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            ref={ref}
            onBlur={onBlur}
            variant="secondary"
            disabled={disabled}
            aria-invalid={!!error}
            aria-describedby={error ? `${valueId} ${id}-error` : valueId}
            className="h-11 w-full justify-start rounded-lg px-4 font-normal active:scale-100 aria-invalid:border aria-invalid:border-danger aria-invalid:bg-danger-tint sm:h-10"
          >
            <CalendarDays aria-hidden />
            <span id={valueId}>
              {selected
                ? formatManilaDate(selected.toISOString().slice(0, 10))
                : 'Choose a date'}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          aria-label={label + ' calendar'}
          align="start"
          sideOffset={4}
          className="w-auto p-0"
        >
          <Calendar
            mode="single"
            required={required}
            timeZone="UTC"
            captionLayout="dropdown"
            startMonth={startMonth}
            endMonth={endMonth}
            autoFocus
            selected={selected}
            defaultMonth={selected}
            disabled={[
              ...(minDate ? [{ before: minDate }] : []),
              ...(maxDate ? [{ after: maxDate }] : []),
            ]}
            onSelect={(date: Date | undefined) => {
              onChange(date ? date.toISOString().slice(0, 10) : null);
              setOpen(false);
            }}
          />
          {clearable && !required && selected && (
            <div className="border-t px-3 py-2">
              <Button
                type="button"
                variant="ghost"
                className="w-full"
                onClick={() => {
                  onChange(null);
                  setOpen(false);
                }}
              >
                Clear date
              </Button>
            </div>
          )}
        </PopoverContent>
      </Popover>
    </FormField>
  );
}
