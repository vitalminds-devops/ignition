'use client';

import { Popover } from 'radix-ui';
import { DayPicker } from 'react-day-picker';
import { useId, useState } from 'react';
import type { JSX } from 'react';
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
}: {
  label: string;
  value?: string | null;
  onChange: (date: string | null) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
  error?: string;
}): JSX.Element {
  const id = useId();
  const [open, setOpen] = useState(false);
  const selected = value ? parseManilaDate(value) : undefined;
  const minDate = min ? parseManilaDate(min) : undefined;
  const maxDate = max ? parseManilaDate(max) : undefined;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <Button
            id={id}
            variant="outline"
            disabled={disabled}
            aria-invalid={!!error}
            aria-describedby={error ? id + '-error' : undefined}
            className="h-11 w-full justify-start"
          >
            {selected ? formatManilaDate(selected) : 'Choose a date'}
          </Button>
        </Popover.Trigger>
        <Popover.Content
          aria-label={label + ' calendar'}
          align="start"
          sideOffset={4}
          className="z-50 rounded-md border bg-card p-3 shadow-md"
        >
          <DayPicker
            mode="single"
            timeZone={MANILA_TIME_ZONE}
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
            classNames={{
              month_caption: 'pb-2 pr-20 font-medium',
              nav: 'absolute right-3 top-2 flex gap-1',
              button_previous:
                'size-9 rounded focus-visible:outline-2 disabled:opacity-40',
              button_next:
                'size-9 rounded focus-visible:outline-2 disabled:opacity-40',
              chevron: 'mx-auto h-5 w-5',
              weekday: 'text-xs text-muted-foreground',
              day_button:
                'size-9 rounded hover:bg-accent focus-visible:outline-2',
              selected:
                '[&>button]:bg-primary [&>button]:text-primary-foreground',
              disabled: 'opacity-40',
            }}
          />
        </Popover.Content>
      </Popover.Root>
      {error && (
        <p id={id + '-error'} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
