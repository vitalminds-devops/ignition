'use client';

import type { JSX } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { listOwnEntries } from './use-outbox';

/** How many of this user's entries are still on the phone, waiting or needing attention. */
export async function countUnsentEntries(userId: string): Promise<number> {
  try {
    return (await listOwnEntries(userId)).length;
  } catch (error) {
    // Signing out must still work; the entries themselves are untouched.
    console.warn('Reading the outbox failed', error);
    return 0;
  }
}

/** AC-43.2: warns before a driver signs out with entries on the phone; they're kept. */
export function UnsentEntriesDialog({
  count,
  onConfirm,
  onCancel,
}: {
  count: number | null;
  onConfirm: () => void;
  onCancel: () => void;
}): JSX.Element {
  const entries = count === 1 ? '1 entry' : `${count} entries`;
  return (
    <AlertDialog
      open={count !== null}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {entries} on this phone haven&apos;t been sent
          </AlertDialogTitle>
          <AlertDialogDescription>
            They stay on this phone and are sent after you sign in again.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Stay signed in</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>Sign out</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
