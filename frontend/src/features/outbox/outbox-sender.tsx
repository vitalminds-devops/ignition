'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { carWashKeys } from '@/features/car-washes/api';
import { tripKeys } from '@/features/trips/api';
import { OUTBOX_CHANGED } from './outbox-store';
import { sendOutbox } from './send-outbox';

/** Sends waiting outbox entries when the driver app opens and whenever signal returns (AC-42.2). */
export function OutboxSender(): null {
  const queryClient = useQueryClient();
  useEffect(() => {
    const send = () => {
      sendOutbox().catch((error: unknown) => {
        // Entries stay queued; the next open, `online` event, or Send now retries.
        console.warn('Outbox send failed', error);
      });
    };
    // A sent entry changes the open trip and last odometer out, which the
    // reconnect refetch read before the send finished.
    const refresh = () => {
      if (!navigator.onLine) return;
      void queryClient.invalidateQueries({ queryKey: tripKeys.all });
      void queryClient.invalidateQueries({ queryKey: carWashKeys.lists });
    };
    send();
    window.addEventListener('online', send);
    window.addEventListener(OUTBOX_CHANGED, refresh);
    return () => {
      window.removeEventListener('online', send);
      window.removeEventListener(OUTBOX_CHANGED, refresh);
    };
  }, [queryClient]);
  return null;
}
