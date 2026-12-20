'use client';

import { Check, ChevronsUpDown } from 'lucide-react';
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { useId, useState } from 'react';
import type { JSX, ReactNode, Ref } from 'react';
import { describedBy, FormField } from './form-field';
import { Button } from '@/components/ui/button';

interface Option {
  value: string;
  label: string;
  isActive?: boolean;
  /** Shown but not selectable, e.g. a driver who already has a login. */
  isDisabled?: boolean;
  /** Short muted text after the label. */
  description?: string;
}

export function Combobox({
  label,
  options,
  value,
  onChange,
  disabled,
  error,
  optional,
  hint,
  ref,
}: {
  label: string;
  options: readonly Option[];
  value?: string | null;
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: string;
  optional?: boolean;
  hint?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}): JSX.Element {
  const id = useId();
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);
  return (
    <FormField
      id={id}
      label={label}
      optional={optional}
      hint={hint}
      error={error}
    >
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            ref={ref}
            variant="secondary"
            disabled={disabled}
            aria-invalid={!!error}
            aria-describedby={describedBy(id, { hint, error })}
            className="h-11 w-full justify-between rounded-lg px-4 font-normal active:scale-100 aria-invalid:border aria-invalid:border-danger aria-invalid:bg-danger-tint sm:h-10"
          >
            <span className="truncate">
              {selected?.label ?? 'Choose an option'}
            </span>
            <ChevronsUpDown aria-hidden className="text-muted-foreground" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          sideOffset={4}
          className="w-(--radix-popover-trigger-width) p-0"
        >
          <Command label={label}>
            <CommandInput
              aria-label={'Search ' + label}
              placeholder="Search…"
            />
            <CommandList className="max-h-60 [scrollbar-width:none]">
              <CommandEmpty>No matching options</CommandEmpty>
              {options
                .filter((option) => option.isActive !== false)
                .map((option) => (
                  <CommandItem
                    key={option.value}
                    value={option.value}
                    keywords={[option.label]}
                    disabled={option.isDisabled}
                    onSelect={() => {
                      onChange(option.value);
                      setOpen(false);
                    }}
                  >
                    {option.label}
                    {option.description && (
                      <span className="text-muted-foreground text-xs">
                        {option.description}
                      </span>
                    )}
                    {option.value === value && (
                      <Check aria-hidden className="ml-auto" />
                    )}
                  </CommandItem>
                ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </FormField>
  );
}
