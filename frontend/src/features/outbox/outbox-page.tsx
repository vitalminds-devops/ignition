'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { JSX } from 'react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/page-states';
import { PlateChip } from '@/components/plate-chip';
import { StatusBadge } from '@/components/status-badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { tripUrl } from '@/features/trips/api';
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import type { TutorialRegistration } from '@/features/tutorials/tutorial-model';
import { Tutorial, useTutorial } from '@/features/tutorials/tutorial-provider';
import { useGuardedAction } from '@/features/tutorials/use-guarded-action';
import { formatManilaDateTime } from '@/lib/formatters';
import { discardOutboxEntries } from './outbox-store';
import type { OutboxKind, QueuedEntry } from './outbox-store';
import { sendOutbox } from './send-outbox';
import { retryQueuedCapture } from './queue-entry';
import { OUTBOX_OFFICE_CORRECTION, recoveryAction } from './outbox-recovery';
import { useOutboxEntries } from './use-outbox';

const KIND_LABELS: Record<OutboxKind, string> = {
  START_TRIP: 'Start trip',
  END_TRIP: 'End trip',
  CAR_WASH: 'Car wash',
};

const EDIT_PATHS: Record<OutboxKind, string> = {
  START_TRIP: '/m/trips/new',
  END_TRIP: '/m/trips/end',
  CAR_WASH: '/m/wash/new',
};

const OUTBOX_TUTORIAL = [
  {
    target: 'outbox-send',
    title: 'Send now when you have signal',
    body: 'Entries also send on their own when signal returns. Until then they stay on this phone.',
  },
  {
    target: 'outbox-entries',
    title: 'Fix what needs attention',
    body: 'An entry the server refused shows why. Tap Edit to fix and resend it, or Discard to drop it.',
  },
];

export function editEntryUrl(entry: QueuedEntry): string {
  return (
    EDIT_PATHS[entry.kind] +
    '?' +
    new URLSearchParams({ entry: entry.localId }).toString()
  );
}

const SEND_TUTORIAL: TutorialRegistration = {
  id: 'action:outbox.send',
  label: 'Send now',
  steps: [
    {
      target: 'outbox-send',
      title: 'Send your entries now',
      body: 'They also send on their own when the phone has signal. Tap this when signal is back and you don’t want to wait.',
    },
  ],
};

const DISCARD_TUTORIAL: TutorialRegistration = {
  id: 'action:outbox.discard',
  label: 'Discard entry',
  steps: [
    {
      target: 'outbox-discard-effect',
      title: 'Check what discarding removes',
      body: 'The entry is deleted from this phone and never sent. A waiting end of the same trip goes with it.',
    },
    {
      target: 'outbox-discard-confirm',
      title: 'Discard the entry',
      body: 'This can’t be undone. Keep leaves it in the Outbox.',
    },
  ],
};

/** `/m/outbox`: the driver's entries on this phone (US-43). Works offline (BR-36). */
export function OutboxPage(): JSX.Element {
  useTutorial({
    id: 'page:outbox',
    label: 'This page',
    steps: OUTBOX_TUTORIAL,
  });
  const { entries, isPending } = useOutboxEntries();
  const [isSignInNeeded, setIsSignInNeeded] = useState(false);
  const [isSending, setIsSending] = useState(false);

  async function sendNow(readAgain = false): Promise<void> {
    setIsSending(true);
    try {
      const result = readAgain
        ? await sendOutbox(undefined, true)
        : await sendOutbox();
      setIsSignInNeeded(result === 'SIGN_IN_NEEDED');
      if (result === 'RETRY_LATER')
        toast.error(
          "Some entries couldn't be sent yet. They stay on this phone.",
        );
    } catch (error) {
      toast.error('Sending failed. Your entries stay on this phone.');
      console.warn('Outbox send failed', error);
    } finally {
      setIsSending(false);
    }
  }

  const guardedSend = useGuardedAction(SEND_TUTORIAL, () => void sendNow());

  const waiting = entries.filter(({ status }) => status === 'WAITING');
  const needsAttention = entries.filter(
    ({ status }) => status === 'NEEDS_ATTENTION',
  );
  const submitting = entries.filter(({ status }) => status === 'SUBMITTING');
  async function retry(entry: QueuedEntry) {
    try {
      if (await retryQueuedCapture(entry)) await sendNow(true);
    } catch {
      toast.error('Could not retry. The entry stays in the Outbox.');
    }
  }
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Outbox</h1>
        <Button
          className="h-11"
          data-tour="outbox-send"
          disabled={!waiting.length && !submitting.length}
          isPending={isSending}
          onClick={guardedSend}
        >
          Send now
        </Button>
      </div>
      {isSignInNeeded && (
        <Alert>
          <AlertTitle>Sign in to send.</AlertTitle>
          <AlertDescription>
            Your entries stay on this phone.{' '}
            <Link className="font-medium underline" href="/login">
              Sign in
            </Link>
          </AlertDescription>
        </Alert>
      )}
      <div className="space-y-6" data-tour="outbox-entries">
        {isPending && <Skeleton className="h-28 w-full rounded-xl" />}
        {!isPending && !entries.length && (
          <EmptyState
            title="Nothing waiting"
            description="Everything you filed has been sent."
          />
        )}
        <EntryGroup
          title="Needs attention"
          entries={needsAttention}
          all={entries}
          onRetry={(entry) => void retry(entry)}
        />
        <EntryGroup title="Submitting" entries={submitting} all={entries} />
        <EntryGroup title="Waiting to send" entries={waiting} all={entries} />
      </div>
    </div>
  );
}

function EntryGroup({
  title,
  entries,
  all,
  onRetry,
}: {
  title: string;
  entries: QueuedEntry[];
  all: QueuedEntry[];
  onRetry?: (entry: QueuedEntry) => void;
}): JSX.Element | null {
  if (!entries.length) return null;
  const id = title.toLowerCase().replaceAll(' ', '-');
  return (
    <section className="space-y-3" aria-labelledby={id}>
      <h2 id={id} className="text-lg font-semibold">
        {title} · {entries.length}
      </h2>
      <ul className="space-y-3">
        {entries.map((entry) => (
          <li key={entry.seq}>
            <EntryCard entry={entry} all={all} onRetry={onRetry} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function EntryCard({
  entry,
  all,
  onRetry,
}: {
  entry: QueuedEntry;
  all: QueuedEntry[];
  onRetry?: (entry: QueuedEntry) => void;
}): JSX.Element {
  const { error } = entry;
  const recovery = recoveryAction(error);
  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{KIND_LABELS[entry.kind]}</span>
          <PlateChip>{entry.summary.vehicle.plateNumber}</PlateChip>
          {error ? (
            <StatusBadge tone="danger">Needs attention</StatusBadge>
          ) : (
            <StatusBadge tone="neutral">
              {entry.status === 'SUBMITTING'
                ? 'Submitting record'
                : 'Waiting to send'}
            </StatusBadge>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          Captured {formatManilaDateTime(entry.capturedAt)}
        </p>
        {error && (
          <div role="note" className="space-y-1 text-sm">
            <p className="font-medium">{error.message}</p>
            {error.details.map((detail, index) => (
              <p key={`${detail.field}-${index}`}>
                {detail.field === 'openChecklistId' ? (
                  <Link
                    className="font-medium underline"
                    href={tripUrl(detail.message)}
                  >
                    Open that trip
                  </Link>
                ) : (
                  detail.message
                )}
              </p>
            ))}
            {recovery === 'office' && <p>{OUTBOX_OFFICE_CORRECTION}</p>}
          </div>
        )}
        <div className="flex gap-3">
          {error && recovery === 'retry' && (
            <Button
              variant="outline"
              className="h-11 flex-1"
              onClick={() => onRetry?.(entry)}
            >
              Retry
            </Button>
          )}
          {error && recovery !== 'retry' && (
            <Button asChild variant="outline" className="h-11 flex-1">
              <Link href={editEntryUrl(entry)}>
                {recovery === 'office' ? 'View' : 'Edit'}
              </Link>
            </Button>
          )}
          {entry.status !== 'SUBMITTING' && (
            <DiscardButton entry={entry} all={all} />
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function DiscardButton({
  entry,
  all,
}: {
  entry: QueuedEntry;
  all: QueuedEntry[];
}): JSX.Element {
  // A queued end trip can't be sent without its queued start (AC-42.4).
  const dependents = all.filter(
    ({ startLocalId }) => startLocalId === entry.localId,
  );
  async function discard(): Promise<void> {
    try {
      if (!(await discardOutboxEntries(entry))) {
        toast.error(
          'This entry changed or is being submitted. Refresh the Outbox and try again.',
        );
        return;
      }
      toast.success(
        dependents.length ? 'Entries discarded' : 'Entry discarded',
      );
    } catch (error) {
      toast.error('Could not discard. Try again.');
      console.warn('Outbox discard failed', error);
    }
  }
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="outline" className="h-11 flex-1">
          Discard
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <Tutorial {...DISCARD_TUTORIAL} />
        <AlertDialogHeader>
          <AlertDialogTitle>Discard this entry?</AlertDialogTitle>
          <AlertDialogDescription data-tour="outbox-discard-effect">
            {dependents.length
              ? 'It will not be sent. Its end trip, waiting in the Outbox, is discarded too.'
              : 'It will not be sent.'}
          </AlertDialogDescription>
          <TutorialReplayLink
            id={DISCARD_TUTORIAL.id}
            className="-ml-3 self-start"
          />
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep</AlertDialogCancel>
          <AlertDialogAction
            data-tour="outbox-discard-confirm"
            variant="destructive"
            onClick={() => void discard()}
          >
            Discard
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
