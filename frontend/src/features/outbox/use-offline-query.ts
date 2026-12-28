'use client';

import { useQuery } from '@tanstack/react-query';
import type { QueryKey, UseQueryResult } from '@tanstack/react-query';
import { useDriverUserId } from './driver-user';
import { readOfflineCopy, saveOfflineCopy } from './offline-copy';
import { isNetworkError } from './send-outbox';

interface OfflineQueryOptions<T> {
  queryKey: QueryKey;
  /** The saved copy's name for this user. */
  name: string;
  queryFn: (signal: AbortSignal) => Promise<T>;
  enabled?: boolean;
  /** Rejects a saved copy that belongs to another record. */
  matches?: (copy: T) => boolean;
}

/**
 * A query for the offline driver forms (AC-42.6): online it saves the response,
 * and without signal it returns the copy saved last time. `networkMode: 'always'`
 * because TanStack's default never runs a query that mounts offline.
 */
export function useOfflineQuery<T>({
  queryKey,
  name,
  queryFn,
  enabled,
  matches,
}: OfflineQueryOptions<T>): UseQueryResult<T> {
  const userId = useDriverUserId();
  return useQuery({
    queryKey,
    enabled,
    networkMode: 'always',
    retry: false,
    // 'always' turns this off. Only with nothing loaded, so a form in use keeps its data (#347).
    refetchOnReconnect: ({ state }) => state.data === undefined,
    queryFn: async ({ signal }) => {
      try {
        const data = await queryFn(signal);
        if (userId)
          saveOfflineCopy(userId, name, data).catch((error: unknown) => {
            // Online still works; only the next offline visit lacks this copy.
            console.warn('Saving the offline copy failed', error);
          });
        return data;
      } catch (error) {
        if (!userId || !isNetworkError(error)) throw error;
        const copy = await readOfflineCopy<T>(userId, name);
        if (copy === undefined || (matches && !matches(copy))) throw error;
        return copy;
      }
    },
  });
}
