'use client';

import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { JSX } from 'react';
import { PlateChip } from '@/components/plate-chip';
import { Button } from '@/components/ui/button';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Skeleton } from '@/components/ui/skeleton';
import {
  listVehicles,
  vehicleKeys,
  vehicleUrl,
} from '@/features/vehicles/api';
import { ApiError } from '@/lib/api-client';

const SEARCH_DELAY_MS = 250;
const RESULT_LIMIT = '10';

/** The header's "Search by plate": jumps to a vehicle profile (AC-08.3). */
export function PlateSearch(): JSX.Element {
  const router = useRouter();
  const trigger = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState('');
  const [term, setTerm] = useState('');
  const query = new URLSearchParams({
    q: term,
    pageSize: RESULT_LIMIT,
  }).toString();
  const results = useQuery({
    queryKey: vehicleKeys.list(query),
    queryFn: ({ signal }) => listVehicles(query, signal),
    enabled: isOpen && term !== '',
  });

  useEffect(() => {
    const timer = setTimeout(() => setTerm(text.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    function toggleOnShortcut(event: KeyboardEvent): void {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey))
        return;
      event.preventDefault();
      setIsOpen((wasOpen) => !wasOpen);
    }
    document.addEventListener('keydown', toggleOnShortcut);
    return () => document.removeEventListener('keydown', toggleOnShortcut);
  }, []);

  function changeOpen(open: boolean): void {
    setIsOpen(open);
    if (open) return;
    setText('');
    setTerm('');
    // CommandDialog has no trigger of its own, so focus goes back by hand.
    trigger.current?.focus();
  }

  function openVehicle(id: string): void {
    changeOpen(false);
    router.push(vehicleUrl(id));
  }

  function renderStatus(): JSX.Element | null {
    if (!term) return <CommandEmpty>Type a plate, brand, or model.</CommandEmpty>;
    if (results.isError) {
      const requestId =
        results.error instanceof ApiError ? results.error.requestId : undefined;
      return (
        <CommandEmpty role="alert">
          Unable to search vehicles.
          {requestId && <span className="block">Request ID {requestId}</span>}
        </CommandEmpty>
      );
    }
    if (results.isPending)
      return (
        <div className="space-y-1 p-2" aria-label="Searching vehicles">
          <Skeleton className="h-11" />
          <Skeleton className="h-11" />
          <Skeleton className="h-11" />
        </div>
      );
    return <CommandEmpty>No vehicles match</CommandEmpty>;
  }

  return (
    <>
      <Button
        ref={trigger}
        variant="secondary"
        onClick={() => setIsOpen(true)}
        aria-label="Search by plate"
        aria-keyshortcuts="Control+K Meta+K"
        className="size-11 rounded-lg font-normal text-subtle-foreground sm:h-9 sm:w-64 sm:justify-start"
      >
        <Search aria-hidden />
        <span className="hidden sm:inline">Search by plate</span>
        <kbd className="ml-auto hidden font-mono text-xs sm:inline">Ctrl K</kbd>
      </Button>
      <CommandDialog
        open={isOpen}
        onOpenChange={changeOpen}
        title="Search by plate"
        description="Find a vehicle by plate, brand, or model and open its profile."
      >
        <CommandInput
          value={text}
          onValueChange={setText}
          placeholder="Plate, brand, or model"
          aria-label="Plate, brand, or model"
          maxLength={100}
        />
        <CommandList>
          {renderStatus()}
          {term && results.data && (
            <CommandGroup heading="Vehicles">
              {results.data.data.map((vehicle) => (
                <CommandItem
                  key={vehicle.id}
                  value={`${vehicle.plateNumber} ${vehicle.brand} ${vehicle.model} ${vehicle.id}`}
                  // The API already matched this term (plates ignoring spaces and dashes); keep cmdk's filter from hiding the row.
                  keywords={[term]}
                  onSelect={() => openVehicle(vehicle.id)}
                >
                  <PlateChip>{vehicle.plateNumber}</PlateChip>
                  <span className="truncate">
                    {vehicle.brand} {vehicle.model}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
        </CommandList>
      </CommandDialog>
    </>
  );
}
