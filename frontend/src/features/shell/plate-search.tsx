'use client';

import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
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
import { listVehicles, vehicleKeys, vehicleUrl } from '@/features/vehicles/api';
import { ApiError } from '@/lib/api-client';
import { askBeforeLeaving } from '@/lib/unsaved-changes';

const SEARCH_DELAY_MS = 250;
const RESULT_LIMIT = '10';
const RECENT_LIMIT = 5;

const recentSchema = z
  .array(
    z.object({
      id: z.string(),
      plateNumber: z.string(),
      brand: z.string(),
      model: z.string(),
    }),
  )
  .max(RECENT_LIMIT);
type RecentVehicle = z.infer<typeof recentSchema>[number];

function recentKey(userId: string): string {
  return 'ignition.plate-search.recent.' + userId;
}

function readRecent(userId: string): RecentVehicle[] {
  try {
    const saved = window.localStorage.getItem(recentKey(userId));
    const parsed = recentSchema.safeParse(JSON.parse(saved ?? '[]'));
    return parsed.success ? parsed.data : [];
  } catch {
    // Storage can be disabled, and the server has no window; start empty.
    return [];
  }
}

function saveRecent(userId: string, recent: RecentVehicle[]): void {
  try {
    window.localStorage.setItem(recentKey(userId), JSON.stringify(recent));
  } catch {
    // Recent searches are a convenience; the search still works without them.
  }
}

/** Forgets the vehicles this account opened from the search in this browser. */
export function clearRecentVehicles(userId: string): void {
  saveRecent(userId, []);
}

function VehicleOption({
  vehicle,
  keyword,
  onSelect,
}: {
  vehicle: RecentVehicle;
  keyword: string;
  onSelect: (vehicle: RecentVehicle) => void;
}): JSX.Element {
  return (
    <CommandItem
      value={`${vehicle.plateNumber} ${vehicle.brand} ${vehicle.model} ${vehicle.id}`}
      // The API already matched this term (plates ignoring spaces and dashes); keep cmdk's filter from hiding the row.
      keywords={[keyword]}
      onSelect={() => onSelect(vehicle)}
    >
      <PlateChip>{vehicle.plateNumber}</PlateChip>
      <span className="truncate">
        {vehicle.brand} {vehicle.model}
      </span>
    </CommandItem>
  );
}

/** The header's "Search by plate": jumps to a vehicle profile (AC-08.3). */
export function PlateSearch({
  userId,
  isShortcutOff = false,
}: {
  userId: string;
  /** While Account settings is open, so windows never stack. */
  isShortcutOff?: boolean;
}): JSX.Element {
  const router = useRouter();
  const trigger = useRef<HTMLButtonElement>(null);
  const [recent, setRecent] = useState(() => readRecent(userId));
  const [isOpen, setIsOpen] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);
  const [text, setText] = useState('');
  const [term, setTerm] = useState('');
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    // Account settings can clear the list while this is mounted.
    if (isOpen) setRecent(readRecent(userId));
  }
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
      // Modifiers first: autofill fires keydown events with no `key` at all.
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k')
        return;
      event.preventDefault();
      if (!isShortcutOff) setIsOpen((open) => !open);
    }
    document.addEventListener('keydown', toggleOnShortcut);
    return () => document.removeEventListener('keydown', toggleOnShortcut);
  }, [isShortcutOff]);

  function changeOpen(open: boolean): void {
    setIsOpen(open);
    if (open) return;
    setText('');
    setTerm('');
    // CommandDialog has no trigger of its own, so focus goes back by hand.
    trigger.current?.focus();
  }

  function openVehicle({ id, plateNumber, brand, model }: RecentVehicle): void {
    const next = [
      { id, plateNumber, brand, model },
      ...recent.filter((vehicle) => vehicle.id !== id),
    ].slice(0, RECENT_LIMIT);
    setRecent(next);
    saveRecent(userId, next);
    changeOpen(false);
    askBeforeLeaving(() => router.push(vehicleUrl(id)));
  }

  function renderStatus(): JSX.Element | null {
    if (!term)
      return <CommandEmpty>Type a plate, brand, or model.</CommandEmpty>;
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
        data-tour="plate-search"
        variant="secondary"
        onClick={() => setIsOpen(true)}
        aria-keyshortcuts="Control+K Meta+K"
        className="size-11 rounded-lg font-normal text-subtle-foreground sm:h-9 sm:w-64 sm:shrink sm:justify-start"
      >
        <Search aria-hidden />
        {/* The visible text names the button (axe label-content-name-mismatch); phones keep it for screen readers. */}
        <span className="sr-only sm:not-sr-only">Search by plate</span>
        <kbd aria-hidden className="ml-auto hidden font-mono text-xs lg:inline">
          Ctrl K
        </kbd>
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
          {!term && recent.length > 0 && (
            <CommandGroup heading="Recent">
              {recent.map((vehicle) => (
                <VehicleOption
                  key={vehicle.id}
                  vehicle={vehicle}
                  keyword=""
                  onSelect={openVehicle}
                />
              ))}
            </CommandGroup>
          )}
          {term && results.data && (
            <CommandGroup heading="Vehicles">
              {results.data.data.map((vehicle) => (
                <VehicleOption
                  key={vehicle.id}
                  vehicle={vehicle}
                  keyword={term}
                  onSelect={openVehicle}
                />
              ))}
            </CommandGroup>
          )}
        </CommandList>
      </CommandDialog>
    </>
  );
}
