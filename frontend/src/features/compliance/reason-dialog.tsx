'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  CancelButton,
  UnsavedChanges,
} from '@/components/forms/unsaved-changes';
import { describedBy, FormField } from '@/components/forms/form-field';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import type { TutorialRegistration } from '@/features/tutorials/tutorial-model';
import { Tutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError } from '@/lib/api-client';

const MAX_REASON = 500;

/** A Dialog that asks for a required reason before a recorded action (void, manual status). */
export function ReasonDialog({
  title,
  description,
  confirmLabel,
  destructive,
  trigger,
  open,
  onOpenChange,
  children,
  onConfirm,
  tutorial,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  trigger?: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children?: ReactNode;
  onConfirm: (reason: string) => Promise<void>;
  /** Steps point at `reason` and `reason-confirm`. */
  tutorial?: TutorialRegistration;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [isPending, setIsPending] = useState(false);

  function changeOpen(next: boolean): void {
    if (isPending) return;
    onOpenChange(next);
    if (!next) {
      setReason('');
      setError('');
      setMessage('');
    }
  }

  async function confirm(): Promise<void> {
    const trimmed = reason.trim();
    if (!trimmed) return setError('Enter a reason.');
    setError('');
    setMessage('');
    setIsPending(true);
    try {
      await onConfirm(trimmed);
      setIsPending(false);
      changeOpen(false);
    } catch (failure) {
      setIsPending(false);
      setMessage(
        failure instanceof ApiError
          ? failure.message
          : 'Unable to reach Ignition. Please try again.',
      );
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent size="sm">
        {tutorial && <Tutorial {...tutorial} />}
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
          {tutorial && (
            <TutorialReplayLink id={tutorial.id} className="-ml-3 self-start" />
          )}
        </DialogHeader>
        <DialogBody className="gap-4">
          {message && (
            <Alert variant="destructive">
              <AlertDescription>{message}</AlertDescription>
            </Alert>
          )}
          {children}
          <FormField id="reason" label="Reason" error={error}>
            <Textarea
              id="reason"
              data-tour="reason"
              value={reason}
              maxLength={MAX_REASON}
              placeholder="Say what was wrong, e.g. dates entered for the wrong vehicle"
              aria-invalid={Boolean(error)}
              aria-describedby={describedBy('reason', { error })}
              onChange={(event) => setReason(event.target.value)}
            />
          </FormField>
        </DialogBody>
        <DialogFooter>
          <CancelButton
            disabled={isPending}
            onClick={() => changeOpen(false)}
          />
          <Button
            data-tour="reason-confirm"
            variant={destructive ? 'destructive' : 'default'}
            isPending={isPending}
            onClick={() => void confirm()}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
        <UnsavedChanges when={reason !== ''} isSaving={isPending} />
      </DialogContent>
    </Dialog>
  );
}
