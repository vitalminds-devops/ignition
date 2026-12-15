'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useDriverUserId } from './driver-user';
import { OUTBOX_CHANGED, outboxStore } from './outbox-store';
import type { QueuedEntry } from './outbox-store';

export const outboxKeys = {
  all: ['outbox'] as const,
  entries: (userId: string) => ['outbox', userId] as const,
};

/** The signed-in driver's outbox entries, oldest first; never another user's (BR-38). */
export async function listOwnEntries(userId: string): Promise<QueuedEntry[]> {
  const entries = await outboxStore.list();
  return entries.filter((entry) => entry.userId === userId);
}

/** Live: refreshes after every outbox write. Empty outside the driver pages. */
export function useOutboxEntries(): {
  entries: QueuedEntry[];
  isPending: boolean;
} {
  const userId = useDriverUserId();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: outboxKeys.entries(userId ?? ''),
    queryFn: () => listOwnEntries(userId ?? ''),
    enabled: !!userId,
    networkMode: 'always',
  });
  useEffect(() => {
    const refresh = () =>
      void queryClient.invalidateQueries({ queryKey: outboxKeys.all });
    window.addEventListener(OUTBOX_CHANGED, refresh);
    return () => window.removeEventListener(OUTBOX_CHANGED, refresh);
  }, [queryClient]);
  return {
    entries: query.data ?? [],
    isPending: !!userId && query.isPending,
  };
}

export function countByStatus(entries: QueuedEntry[]): {
  waiting: number;
  needsAttention: number;
} {
  const waiting = entries.filter(({ status }) => status === 'WAITING').length;
  return { waiting, needsAttention: entries.length - waiting };
}
