'use client';

import { useContext, useEffect, useState } from 'react';
import type { ComponentProps, JSX } from 'react';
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
import { Button } from '@/components/ui/button';
import { addGuard, askBeforeLeaving, LeaveScope } from '@/lib/unsaved-changes';

/**
 * Put it in a form, inside its Dialog if it has one. While `when` is true, closing
 * the Dialog, following a link, Back, and reload ask before the changes are discarded.
 */
export function UnsavedChanges({ when }: { when: boolean }): JSX.Element {
  const scope = useContext(LeaveScope);
  const [leave, setLeave] = useState<(() => void) | null>(null);
  useEffect(() => {
    if (!when) return;
    const removeGuard = addGuard({
      scope,
      ask: (next) => setLeave(() => next),
    });
    return () => {
      removeGuard();
      // A save closed the question, so later edits must not reopen it.
      setLeave(null);
    };
  }, [when, scope]);
  return (
    <AlertDialog
      open={!!leave}
      onOpenChange={(open) => {
        if (!open) setLeave(null);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Discard your changes?</AlertDialogTitle>
          <AlertDialogDescription>
            Your changes haven&apos;t been saved.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep editing</AlertDialogCancel>
          <AlertDialogAction onClick={() => leave?.()}>
            Discard changes
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** A form's Cancel button: asks first when `UnsavedChanges` in the same Dialog or page has changes. */
export function CancelButton({
  onClick,
  children = 'Cancel',
  ...props
}: Omit<ComponentProps<typeof Button>, 'onClick'> & {
  onClick: () => void;
}): JSX.Element {
  const scope = useContext(LeaveScope);
  return (
    <Button
      type="button"
      variant="outline"
      {...props}
      onClick={() => askBeforeLeaving(onClick, scope)}
    >
      {children}
    </Button>
  );
}
