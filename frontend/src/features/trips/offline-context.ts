'use client';

import type { UseQueryResult } from '@tanstack/react-query';
import { lookupKeys, listActiveLookups } from '@/features/lookups/api';
import type { LookupValue } from '@/features/lookups/api';
import { useOfflineQuery } from '@/features/outbox/use-offline-query';
import { getNewTripContext, getTrip, tripKeys } from './api';
import type { NewTripContext, Trip } from './api';

/** Assigned or available vehicles, the open trip, and last odometer out; the saved copy offline (AC-42.6). */
export function useTripContext(enabled = true): UseQueryResult<NewTripContext> {
  return useOfflineQuery({
    queryKey: tripKeys.context,
    name: 'new-trip-context',
    queryFn: getNewTripContext,
    enabled,
  });
}

export function useSiteAreas(): UseQueryResult<LookupValue[]> {
  return useOfflineQuery({
    queryKey: lookupKeys.list('SITE_AREA', true),
    name: 'site-areas',
    queryFn: (signal) => listActiveLookups('SITE_AREA', signal),
  });
}

/** The open trip's detail, kept so End trip has its odometer in without signal. */
export function useOpenTrip(id: string | null): UseQueryResult<Trip> {
  return useOfflineQuery({
    queryKey: tripKeys.detail(id ?? ''),
    name: 'open-trip',
    queryFn: (signal) => getTrip(id ?? '', signal),
    enabled: !!id,
    matches: (copy) => copy.id === id,
  });
}
