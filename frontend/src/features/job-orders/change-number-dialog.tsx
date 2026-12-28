'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  ConfirmWarningsDialog,
  useWarningConfirmation,
} from '@/components/forms/confirm-warnings-dialog';
import {
  CancelButton,
  UnsavedChanges,
} from '@/components/forms/unsaved-changes';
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
} from '@/components/ui/dialog';
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import type { TutorialRegistration } from '@/features/tutorials/tutorial-model';
import { Tutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { jobOrderKeys, jobOrderUrl } from './api';
import type { JobOrder } from './api';
import { JoNumberInput } from './jo-number-input';
import { joNumberSchema } from './schemas';

const TUTORIAL: TutorialRegistration = {
  id: 'action:job-order.change-number',
  label: 'Change JO number',
  steps: [
    {
      target: 'transition-field',
      title: 'Enter the JO number',
      body: 'Type the number from the paper job order. The year follows the date requested.',
    },
    {
      target: 'transition-confirm',
      title: 'Change the number',
      body: 'Only the number changes. The status and approval stay the same, and the change is recorded in the history.',
    },
  ],
};

/** AC-17.5: renumber a job order in any status; a used number stays on the field. */
export function ChangeNumberDialog({
  order,
  csrfToken,
  onClose,
}: {
  order: JobOrder;
  csrfToken: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState(order.number.slice(-4));
  const [error, setError] = useState('');
  const [problem, setProblem] = useState('');
  const [isPending, setIsPending] = useState(false);
  // A number far after the last one asks to confirm first (JO_NUMBER_JUMP).
  const warnings = useWarningConfirmation(save);

  async function save(json: {
    numberSeq: number;
    confirmWarnings?: string[];
  }): Promise<void> {
    const saved = await getBrowserApi().request<JobOrder>(
      jobOrderUrl(order.id) + '/number',
      { method: 'POST', json, csrfToken },
    );
    toast.success(`${saved.number} saved.`);
    void queryClient.invalidateQueries({ queryKey: jobOrderKeys.all });
    onClose();
  }

  function showFailure(failure: unknown): void {
    if (!(failure instanceof ApiError))
      return setProblem('Unable to reach Ignition. Please try again.');
    const detail = failure.details.find(({ field }) => field === 'numberSeq');
    if (detail) return setError(detail.message);
    setProblem(failure.message);
  }

  async function confirm(): Promise<void> {
    const parsed = joNumberSchema.safeParse(value);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (!parsed.data) return setError('Enter a JO number.');
    setError('');
    setProblem('');
    setIsPending(true);
    try {
      await warnings.submit({ numberSeq: Number(parsed.data) });
    } catch (failure) {
      showFailure(failure);
    } finally {
      setIsPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !isPending && onClose()}>
      <DialogContent size="sm">
        <Tutorial {...TUTORIAL} />
        <DialogHeader>
          <DialogTitle>Change JO number</DialogTitle>
          <DialogDescription>
            Only the number changes. The status and approval stay the same.
          </DialogDescription>
          <TutorialReplayLink id={TUTORIAL.id} className="-ml-3 self-start" />
        </DialogHeader>
        <DialogBody className="gap-4">
          {problem && (
            <Alert variant="destructive">
              <AlertDescription>{problem}</AlertDescription>
            </Alert>
          )}
          <div data-tour="transition-field">
            <JoNumberInput
              id="change-number"
              year={order.dateRequested.slice(0, 4)}
              value={value}
              onChange={setValue}
              error={error}
            />
          </div>
        </DialogBody>
        <DialogFooter>
          <CancelButton disabled={isPending} onClick={onClose}>
            Go back
          </CancelButton>
          <Button
            data-tour="transition-confirm"
            isPending={isPending}
            onClick={() => void confirm()}
          >
            Change JO number
          </Button>
        </DialogFooter>
        <UnsavedChanges
          when={value !== order.number.slice(-4)}
          isSaving={isPending}
        />
      </DialogContent>
      <ConfirmWarningsDialog
        warnings={warnings.confirmation?.warnings ?? null}
        onConfirm={warnings.confirm}
        onCancel={warnings.cancel}
        onError={(failure) => {
          warnings.cancel();
          showFailure(failure);
        }}
      />
    </Dialog>
  );
}
