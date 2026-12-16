'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Ellipsis, Pencil, Printer } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { DatePicker } from '@/components/forms/date-picker';
import { describedBy, FormField } from '@/components/forms/form-field';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { getPublicEnv } from '@/lib/env';
import { manilaToday } from '@/lib/formatters';
import { useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { jobOrderKeys, jobOrderUrl, getJobOrder } from './api';
import type { JobOrder, JobOrderListItem } from './api';

type Transition =
  | 'submit'
  | 'approve'
  | 'return'
  | 'start'
  | 'hold'
  | 'resume'
  | 'complete'
  | 'cancel';
type DialogAction = 'return' | 'start' | 'hold' | 'complete' | 'cancel';

interface DialogSpec {
  title: string;
  description: string;
  confirmLabel: string;
  field: {
    name: string;
    label: string;
    kind: 'text' | 'date';
    placeholder?: string;
  };
  isDestructive?: boolean;
}

const DIALOGS: Record<DialogAction, DialogSpec> = {
  return: {
    title: 'Return for changes',
    description: 'The job order goes back to Draft with your note.',
    confirmLabel: 'Return job order',
    field: {
      name: 'note',
      label: 'Note',
      kind: 'text',
      placeholder: 'What to change before resubmitting',
    },
  },
  start: {
    title: 'Start work',
    description: 'The job order moves to In progress.',
    confirmLabel: 'Start work',
    field: { name: 'dateStarted', label: 'Date started', kind: 'date' },
  },
  hold: {
    title: 'Put on hold',
    description: 'Work pauses until someone resumes it.',
    confirmLabel: 'Put on hold',
    field: {
      name: 'reason',
      label: 'Reason',
      kind: 'text',
      placeholder: 'Waiting for the brake pads to arrive',
    },
  },
  complete: {
    title: 'Complete job order',
    description: 'The job order is locked once completed.',
    confirmLabel: 'Complete job order',
    field: { name: 'dateCompleted', label: 'Date completed', kind: 'date' },
  },
  cancel: {
    title: 'Cancel job order',
    description: 'A cancelled job order is locked and cannot be reopened.',
    confirmLabel: 'Cancel job order',
    field: {
      name: 'reason',
      label: 'Reason',
      kind: 'text',
      placeholder: 'Duplicate of another job order',
    },
    isDestructive: true,
  },
};

const BUTTON_LABELS: Record<Transition, string> = {
  submit: 'Submit for approval',
  approve: 'Approve',
  return: 'Return',
  start: 'Start',
  hold: 'Hold',
  resume: 'Resume',
  complete: 'Complete',
  cancel: 'Cancel job order',
};
const SUCCESS: Record<Transition, string> = {
  submit: 'submitted for approval',
  approve: 'approved',
  return: 'returned to Draft',
  start: 'started',
  hold: 'put on hold',
  resume: 'resumed',
  complete: 'completed',
  cancel: 'cancelled',
};
const ORDER: Transition[] = [
  'submit',
  'approve',
  'return',
  'start',
  'resume',
  'complete',
  'hold',
  'cancel',
];
const MAX_TEXT = { note: 2000, reason: 500 } as const;

export function pdfUrl(id: string): string {
  return getPublicEnv().NEXT_PUBLIC_API_URL + jobOrderUrl(id) + '/pdf';
}

/**
 * Runs a lifecycle action. A 409 means someone else acted first: say what
 * happened and reload the record (AC-20.3). Other errors go to the caller.
 */
export function useTransition(order: JobOrder | null, csrfToken: string) {
  const queryClient = useQueryClient();
  async function refresh(): Promise<void> {
    await queryClient.invalidateQueries({ queryKey: jobOrderKeys.all });
    // Stock and vehicle status follow approval, start, and completion.
    void queryClient.invalidateQueries({ queryKey: ['vehicles'] });
    void queryClient.invalidateQueries({ queryKey: ['spare-parts'] });
  }
  return async function run(
    action: Transition,
    json?: Record<string, string>,
  ): Promise<'done' | 'changed'> {
    if (!order) return 'changed';
    try {
      await getBrowserApi().request<JobOrder>(
        jobOrderUrl(order.id) + '/' + action,
        { method: 'POST', json: json ?? {}, csrfToken },
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        toast.error(error.message);
        await refresh();
        return 'changed';
      }
      throw error;
    }
    toast.success(`${order.number} ${SUCCESS[action]}`);
    await refresh();
    return 'done';
  };
}

/** The record's buttons, only those in `allowedActions` (never decided here). */
export function JobOrderActions({
  order,
  csrfToken,
}: {
  order: JobOrder;
  csrfToken: string;
}) {
  const run = useTransition(order, csrfToken);
  const [dialog, setDialog] = useState<DialogAction | null>(null);
  const [pending, setPending] = useState<Transition | null>(null);
  const allowed = new Set(order.allowedActions);

  async function press(action: Transition): Promise<void> {
    if (action in DIALOGS) return setDialog(action as DialogAction);
    setPending(action);
    try {
      // Loading only: run() shows its own success and conflict toasts.
      await toast.promise(run(action), { loading: 'Saving…' }).unwrap();
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Unable to reach Ignition. Please try again.',
      );
    } finally {
      setPending(null);
    }
  }

  return (
    <div
      className="flex flex-wrap items-center gap-2"
      data-tour="job-order-actions"
    >
      {ORDER.filter((action) => allowed.has(action)).map((action) => (
        <Button
          key={action}
          variant={
            action === 'cancel' || action === 'hold' || action === 'return'
              ? 'outline'
              : 'default'
          }
          isPending={pending === action}
          disabled={pending !== null}
          onClick={() => void press(action)}
        >
          {BUTTON_LABELS[action]}
        </Button>
      ))}
      {allowed.has('update') && (
        <Button asChild variant="outline">
          <Link href={jobOrderUrl(order.id) + '/edit'}>
            <Pencil aria-hidden /> Edit
          </Link>
        </Button>
      )}
      <Button asChild variant="outline">
        <a href={pdfUrl(order.id)} target="_blank" rel="noreferrer">
          <Printer aria-hidden /> Print
        </a>
      </Button>
      {dialog && (
        <TransitionDialog
          action={dialog}
          order={order}
          run={run}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

/** Workflow actions for a job order row, using the detail endpoint's allowedActions. */
export function JobOrderRowActions({
  order,
  csrfToken,
}: {
  order: JobOrderListItem;
  csrfToken: string;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialog, setDialog] = useState<DialogAction | null>(null);
  const [pending, setPending] = useState<Transition | null>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const detail = useQuery({
    queryKey: jobOrderKeys.detail(order.id),
    queryFn: ({ signal }) => getJobOrder(order.id, signal),
    enabled: menuOpen,
    retry: false,
  });
  const record = detail.data;
  const allowed = new Set(record?.allowedActions ?? []);
  const run = useTransition(record ?? null, csrfToken);

  async function press(action: Transition): Promise<void> {
    if (action in DIALOGS) {
      setDialog(action as DialogAction);
      return;
    }
    setPending(action);
    try {
      await toast.promise(run(action), { loading: 'Saving…' }).unwrap();
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Unable to reach Ignition. Please try again.',
      );
    } finally {
      setPending(null);
    }
  }

  return (
    <>
      <DropdownMenu modal={false} open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            ref={menuButton}
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${order.number}`}
          >
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">
          {!record ? (
            <DropdownMenuItem disabled>
              {detail.isError ? 'Could not load actions' : 'Loading actions…'}
            </DropdownMenuItem>
          ) : (
            <>
              {ORDER.filter(
                (action) => action !== 'cancel' && allowed.has(action),
              ).map((action) => (
                <DropdownMenuItem
                  key={action}
                  disabled={pending !== null}
                  onSelect={() => void press(action)}
                >
                  {BUTTON_LABELS[action]}
                </DropdownMenuItem>
              ))}
              {(allowed.has('update') || allowed.has('cancel')) && (
                <DropdownMenuSeparator />
              )}
              {allowed.has('update') && (
                <DropdownMenuItem asChild>
                  <Link href={jobOrderUrl(order.id) + '/edit'}>
                    <Pencil aria-hidden /> Edit
                  </Link>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem asChild>
                <a href={pdfUrl(order.id)} target="_blank" rel="noreferrer">
                  <Printer aria-hidden /> Print
                </a>
              </DropdownMenuItem>
              {allowed.has('cancel') && <DropdownMenuSeparator />}
              {allowed.has('cancel') && (
                <DropdownMenuItem
                  variant="destructive"
                  disabled={pending !== null}
                  onSelect={() => void press('cancel')}
                >
                  {BUTTON_LABELS.cancel}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href={jobOrderUrl(order.id)}>
                  <ArrowUpRight aria-hidden /> View details
                </Link>
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {dialog && record && (
        <TransitionDialog
          action={dialog}
          order={record}
          run={run}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}

/** Stock-linked lines are issued from stock when the order completes. */
function PartsToIssue({ order }: { order: JobOrder }) {
  const lines = order.materials.filter((line) => line.sparePart);
  if (!lines.length) return null;
  return (
    <div className="space-y-2 text-sm">
      <p className="font-medium">Parts issued from stock</p>
      <ul className="space-y-1">
        {lines.map((line) => (
          <li key={line.id}>
            <span className="font-mono">{line.sparePart?.code}</span>{' '}
            {line.description} · {line.quantity} {line.unit}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TransitionDialog({
  action,
  order,
  run,
  onClose,
}: {
  action: DialogAction;
  order: JobOrder;
  run: ReturnType<typeof useTransition>;
  onClose: () => void;
}) {
  const spec = DIALOGS[action];
  const isDate = spec.field.kind === 'date';
  const [value, setValue] = useState(isDate ? manilaToday() : '');
  const [error, setError] = useState('');
  const [problem, setProblem] = useState<{
    message: string;
    lines: string[];
  } | null>(null);
  const [isPending, setIsPending] = useState(false);
  const fieldId = 'transition-' + spec.field.name;

  async function confirm(): Promise<void> {
    const trimmed = value.trim();
    if (!trimmed)
      return setError(
        isDate
          ? 'Choose the date.'
          : `Enter a ${spec.field.label.toLowerCase()}.`,
      );
    setError('');
    setProblem(null);
    setIsPending(true);
    try {
      await run(action, { [spec.field.name]: trimmed });
      onClose();
    } catch (failure) {
      setIsPending(false);
      if (!(failure instanceof ApiError))
        return setProblem({
          message: 'Unable to reach Ignition. Please try again.',
          lines: [],
        });
      // INSUFFICIENT_STOCK lists every short part; receive stock, then retry.
      setProblem({
        message: failure.message,
        lines:
          failure.code === 'INSUFFICIENT_STOCK'
            ? failure.details.map(({ message }) => message)
            : [],
      });
    }
  }

  let input: ReactNode;
  if (isDate)
    input = (
      <DatePicker
        label={spec.field.label}
        value={value}
        max={manilaToday()}
        onChange={(next) => setValue(next ?? '')}
        error={error}
      />
    );
  else
    input = (
      <FormField id={fieldId} label={spec.field.label} error={error}>
        <Textarea
          id={fieldId}
          placeholder={spec.field.placeholder}
          value={value}
          maxLength={MAX_TEXT[spec.field.name as keyof typeof MAX_TEXT]}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy(fieldId, { error })}
          onChange={(event) => setValue(event.target.value)}
        />
      </FormField>
    );

  return (
    <Dialog open onOpenChange={(open) => !open && !isPending && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{spec.title}</DialogTitle>
          <DialogDescription>{spec.description}</DialogDescription>
        </DialogHeader>
        <DialogBody className="gap-4">
          {problem && (
            <Alert variant="destructive">
              <AlertDescription>
                <p>{problem.message}</p>
                {problem.lines.length > 0 && (
                  <ul className="mt-1 list-disc pl-4">
                    {problem.lines.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                )}
              </AlertDescription>
            </Alert>
          )}
          {action === 'complete' && <PartsToIssue order={order} />}
          {input}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" disabled={isPending} onClick={onClose}>
            Go back
          </Button>
          <Button
            variant={spec.isDestructive ? 'destructive' : 'default'}
            isPending={isPending}
            onClick={() => void confirm()}
          >
            {spec.confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
