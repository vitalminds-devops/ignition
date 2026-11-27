'use client';

import { Command } from 'cmdk';
import { Popover } from 'radix-ui';
import { useId, useState } from 'react';
import type { JSX } from 'react';
import { Button } from '@/components/ui/button';

interface Option {
  value: string;
  label: string;
  isActive?: boolean;
}

export function Combobox({
  label,
  options,
  value,
  onChange,
  disabled,
  error,
}: {
  label: string;
  options: readonly Option[];
  value?: string | null;
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: string;
}): JSX.Element {
  const id = useId();
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);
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
            {selected?.label ?? 'Choose an option'}
          </Button>
        </Popover.Trigger>
        <Popover.Content
          align="start"
          sideOffset={4}
          className="z-50 w-[var(--radix-popover-trigger-width)] rounded-md border bg-card p-2 shadow-md"
        >
          <Command label={label}>
            <Command.Input
              aria-label={'Search ' + label}
              placeholder="Search…"
              className="h-10 w-full rounded-md border border-input px-2"
            />
            <Command.List className="mt-1 max-h-60 overflow-y-auto">
              <Command.Empty className="px-2 py-3 text-muted-foreground">
                No matching options
              </Command.Empty>
              {options
                .filter((option) => option.isActive !== false)
                .map((option) => (
                  <Command.Item
                    key={option.value}
                    value={option.value}
                    keywords={[option.label]}
                    className="cursor-pointer rounded-md px-2 py-2 data-[selected=true]:bg-accent"
                    onSelect={() => {
                      onChange(option.value);
                      setOpen(false);
                    }}
                  >
                    {option.label}
                  </Command.Item>
                ))}
            </Command.List>
          </Command>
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
