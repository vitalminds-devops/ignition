'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import type { TutorialRegistration } from '@/features/tutorials/tutorial-model';
import { Tutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import {
  ASSIGNMENT_CHANGED_MESSAGE,
  assignmentKeys,
  assignmentsPath,
} from './api';
import type { Assignment } from './api';

const RELEASE_TUTORIAL: TutorialRegistration = {
  id: 'action:assignment.release',
  label: 'Release driver',
  steps: [
    {
      target: 'release-note',
      title: 'Add a note if it helps',
      body: 'Say why the driver is being released. It shows in the assignment history.',
    },
    {
      target: 'release-confirm',
      title: 'Release the driver',
      body: 'The assignment ends now and the vehicle becomes available.',
    },
  ],
};

/** AC-26.3: ends a current assignment with an optional note. */
export function ReleaseDialog({
  assignment,
  csrfToken,
  open,
  onOpenChange,
  returnFocus,
}: {
  assignment: Assignment;
  csrfToken: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocus?: () => void;
}) {
  const queryClient = useQueryClient();
  const noteId = useId();
  const [note, setNote] = useState('');
  const [isPending, setIsPending] = useState(false);
  const [message, setMessage] = useState('');

  function changeOpen(next: boolean): void {
    if (isPending) return;
    setMessage('');
    setNote('');
    onOpenChange(next);
  }

  async function release(): Promise<void> {
    setIsPending(true);
    setMessage('');
    try {
      await getBrowserApi().request<Assignment>(
        `${assignmentsPath}/${assignment.id}/end`,
        { method: 'POST', json: { note: note.trim() || null }, csrfToken },
      );
      setIsPending(false);
      toast.success('Driver released');
      onOpenChange(false);
      setNote('');
      await queryClient.invalidateQueries({ queryKey: assignmentKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['drivers'] });
      void queryClient.invalidateQueries({ queryKey: ['vehicles'] });
    } catch (error) {
      setIsPending(false);
      if (error instanceof ApiError && error.code === 'ASSIGNMENT_CHANGED') {
        setMessage(ASSIGNMENT_CHANGED_MESSAGE);
        void queryClient.invalidateQueries({ queryKey: assignmentKeys.all });
        return;
      }
      setMessage(
        error instanceof ApiError
          ? error.message
          : 'Could not release the driver. Try again.',
      );
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={changeOpen}>
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          if (!returnFocus) return;
          event.preventDefault();
          returnFocus();
        }}
      >
        <Tutorial {...RELEASE_TUTORIAL} />
        <AlertDialogHeader>
          <AlertDialogTitle>
            Release {assignment.driver.name} from{' '}
            {assignment.vehicle.plateNumber}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            The assignment ends now and the vehicle becomes available.
          </AlertDialogDescription>
          <TutorialReplayLink id={RELEASE_TUTORIAL.id} className="sm:-ml-3" />
        </AlertDialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor={noteId} className="text-[13px]">
            Note{' '}
            <span className="font-normal text-subtle-foreground">
              (optional)
            </span>
          </Label>
          <Textarea
            id={noteId}
            data-tour="release-note"
            rows={3}
            maxLength={500}
            placeholder="Why the driver is being released"
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
        {message && (
          <Alert variant="destructive">
            <AlertDescription>{message}</AlertDescription>
          </Alert>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <Button
            data-tour="release-confirm"
            variant="destructive"
            isPending={isPending}
            onClick={() => void release()}
          >
            Release driver
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
