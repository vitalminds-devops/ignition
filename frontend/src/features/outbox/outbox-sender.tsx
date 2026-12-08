'use client';

import { useEffect } from 'react';
import { sendOutbox } from './send-outbox';

/** Sends waiting outbox entries when the driver app opens and whenever signal returns (AC-42.2). */
export function OutboxSender(): null {
  useEffect(() => {
    const send = () => {
      sendOutbox().catch((error: unknown) => {
        // Entries stay queued; the next open, `online` event, or Send now retries.
        console.warn('Outbox send failed', error);
      });
    };
    send();
    window.addEventListener('online', send);
    return () => window.removeEventListener('online', send);
  }, []);
  return null;
}
