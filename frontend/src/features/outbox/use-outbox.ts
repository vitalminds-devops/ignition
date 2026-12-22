'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useDriverUserId } from './driver-user';
import { OUTBOX_CHANGED, outboxStore, sameEntryRevision } from './outbox-store';
import type { OutboxKind, QueuedEntry } from './outbox-store';
import { OUTBOX_EDIT_CONFLICT, outboxEditorBlock } from './outbox-recovery';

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
    const channel =
      typeof BroadcastChannel === 'undefined'
        ? undefined
        : new BroadcastChannel(OUTBOX_CHANGED);
    if (channel) channel.onmessage = refresh;
    return () => {
      window.removeEventListener(OUTBOX_CHANGED, refresh);
      channel?.close();
    };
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
  const waiting = entries.filter(
    ({ status }) => status !== 'NEEDS_ATTENTION',
  ).length;
  return { waiting, needsAttention: entries.length - waiting };
}

/** Keep the first revision the editor saw, even when the live query changes. */
export function useOutboxDraft(
  entries: QueuedEntry[],
  localId: string | null,
  kind: OutboxKind,
  requireEditable = true,
) {
  const userId = useDriverUserId();
  const [initial, setInitial] = useState<QueuedEntry>();
  const current = entries.find(
    (entry) =>
      entry.localId === localId &&
      entry.kind === kind &&
      entry.userId === userId,
  );
  const saved =
    initial?.localId === localId && initial.userId === userId
      ? initial
      : undefined;
  if (initial !== saved || (!saved && current)) setInitial(saved ?? current);
  const entry = saved ?? current;
  const blocked =
    entry && requireEditable
      ? sameEntryRevision(current, entry)
        ? outboxEditorBlock(entry)
        : OUTBOX_EDIT_CONFLICT
      : undefined;
  return { entry, blocked };
}
