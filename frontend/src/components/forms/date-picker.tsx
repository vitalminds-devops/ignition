'use client';

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { CalendarDays } from 'lucide-react';
import { Calendar } from '@/components/ui/calendar';
import { useId, useState } from 'react';
import type { JSX } from 'react';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import {
  formatManilaDate,
  manilaToday,
  MANILA_TIME_ZONE,
  parseManilaDate,
} from '@/lib/formatters';

export function DatePicker({
  label,
  value,
  onChange,
  min,
  max,
  disabled,
  error,
  yearRange,
}: {
  label: string;
  value?: string | null;
  onChange: (date: string | null) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
  error?: string;
  /** Adds month and year dropdowns for dates far from today, like birthdates. */
  yearRange?: [number, number];
}): JSX.Element {
  const id = useId();
  const [open, setOpen] = useState(false);
  const selected = value ? parseManilaDate(value) : undefined;
  const minDate = min ? parseManilaDate(min) : undefined;
  const maxDate = max ? parseManilaDate(max) : undefined;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-[13px]">
        {label}
      </Label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            variant="secondary"
            disabled={disabled}
            aria-invalid={!!error}
            aria-describedby={error ? id + '-error' : undefined}
            className="h-11 w-full justify-start rounded-lg px-4 font-normal active:scale-100 aria-invalid:border aria-invalid:border-danger aria-invalid:bg-danger-tint sm:h-10"
          >
            <CalendarDays aria-hidden />
            {selected ? formatManilaDate(selected) : 'Choose a date'}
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
            timeZone={MANILA_TIME_ZONE}
            {...(yearRange && {
              captionLayout: 'dropdown' as const,
              startMonth: new Date(yearRange[0], 0),
              endMonth: new Date(yearRange[1], 11),
            })}
            autoFocus
            selected={selected}
            defaultMonth={selected ?? minDate ?? maxDate}
            disabled={[
              ...(minDate ? [{ before: minDate }] : []),
              ...(maxDate ? [{ after: maxDate }] : []),
            ]}
            onSelect={(date) => {
              onChange(date ? manilaToday(date) : null);
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
      {error && (
        <p id={id + '-error'} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
