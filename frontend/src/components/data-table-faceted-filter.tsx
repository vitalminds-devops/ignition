'use client';

import { Check, CirclePlus } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';

export interface FacetOption {
  value: string;
  label: string;
}

/**
 * shadcn's data-table faceted filter as a single choice, because list APIs take
 * one value per filter. An empty `value` means no filter.
 */
export function DataTableFacetedFilter({
  title,
  options,
  value,
  onChange,
}: {
  title: string;
  options: readonly FacetOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);

  function choose(next: string): void {
    onChange(next);
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" className="border-dashed">
          <CirclePlus aria-hidden />
          {title}
          {selected && (
            <>
              <Separator orientation="vertical" className="mx-0.5 h-4" />
              <Badge variant="neutral" className="h-5 px-2 text-foreground">
                {selected.label}
              </Badge>
            </>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-0">
        <Command label={title}>
          <CommandInput
            aria-label={'Search ' + title.toLowerCase()}
            placeholder={title}
          />
          <CommandList className="[scrollbar-width:none]">
            <CommandEmpty>No results</CommandEmpty>
            <CommandGroup>
              {options.map((option) => (
                <CommandItem
                  key={option.value}
                  value={option.value}
                  keywords={[option.label]}
                  onSelect={() =>
                    choose(option.value === value ? '' : option.value)
                  }
                >
                  <Check
                    aria-hidden
                    className={
                      option.value === value ? 'opacity-100' : 'opacity-0'
                    }
                  />
                  {option.label}
                </CommandItem>
              ))}
            </CommandGroup>
            {selected && (
              <>
                <CommandSeparator />
                <CommandGroup>
                  <CommandItem
                    onSelect={() => choose('')}
                    className="justify-center"
                  >
                    Clear filter
                  </CommandItem>
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
