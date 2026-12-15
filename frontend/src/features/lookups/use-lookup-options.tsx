'use client';

import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { listActiveLookups, lookupKeys } from './api';
import type { LookupType } from './api';

/** Active values for a picker, plus the record's current value even if it's been deactivated. */
export function useLookupOptions(
  type: LookupType,
  current?: { id: string; name: string } | null,
) {
  const query = useQuery({
    queryKey: lookupKeys.list(type, true),
    queryFn: ({ signal }) => listActiveLookups(type, signal),
    retry: false,
  });
  const options = (query.data ?? []).map(({ id, name }) => ({
    value: id,
    label: name,
  }));
  if (current && !options.some(({ value }) => value === current.id))
    options.push({ value: current.id, label: current.name });
  const hint = query.isError ? (
    <span>
      Couldn&apos;t load the list.{' '}
      <Button
        type="button"
        variant="link"
        onClick={() => void query.refetch()}
        className="h-auto p-0 text-[13px] font-medium text-foreground underline"
      >
        Retry
      </Button>
    </span>
  ) : undefined;
  return { options, isPending: query.isPending, hint };
}
