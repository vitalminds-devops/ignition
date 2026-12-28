'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Check,
  CornerUpLeft,
  Ellipsis,
  Pencil,
  Printer,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import {
  CancelButton,
  UnsavedChanges,
} from '@/components/forms/unsaved-changes';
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
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import type { TutorialRegistration } from '@/features/tutorials/tutorial-model';
import {
  Tutorial,
  useOptionalTutorials,
} from '@/features/tutorials/tutorial-provider';
import { useGuardedAction } from '@/features/tutorials/use-guarded-action';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { getPublicEnv } from '@/lib/env';
import { EARLIEST_WORK_DAY, manilaToday, workDayError } from '@/lib/formatters';
import { useManilaToday } from '@/lib/use-manila-today';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { jobOrderKeys, jobOrderUrl, getJobOrder } from './api';
import type { JobOrder, JobOrderListItem } from './api';
import { ChangeNumberDialog } from './change-number-dialog';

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
type ImmediateAction = 'submit' | 'approve' | 'resume' | 'print';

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
  /** Steps point at `transition-field`, `transition-parts`, and `transition-confirm`. */
  tutorial: TutorialRegistration;
}

function dialogTutorial(
  action: DialogAction,
  label: string,
  steps: [field: [string, string], confirm: [string, string]],
): TutorialRegistration {
  const [[fieldTitle, fieldBody], [confirmTitle, confirmBody]] = steps;
  return {
    id: `action:job-order.${action}`,
    label,
    steps: [
      { target: 'transition-field', title: fieldTitle, body: fieldBody },
      ...(action === 'complete'
        ? [
            {
              target: 'transition-parts',
              title: 'Check the parts',
              body: 'These stock-linked parts are issued from stock when you complete the job order, less any already issued to it by hand.',
            },
          ]
        : []),
      { target: 'transition-confirm', title: confirmTitle, body: confirmBody },
    ],
  };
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
    tutorial: dialogTutorial('return', 'Return job order', [
      [
        'Say what to change',
        'The requester reads your note before fixing and resubmitting the job order.',
      ],
      ['Return the job order', 'It goes back to Draft for changes.'],
    ]),
  },
  start: {
    title: 'Start work',
    description: 'The job order moves to In progress.',
    confirmLabel: 'Start work',
    field: { name: 'dateStarted', label: 'Date started', kind: 'date' },
    tutorial: dialogTutorial('start', 'Start work', [
      [
        'Check the start date',
        'Today is filled in. Choose an earlier date if work began before today.',
      ],
      ['Start work', 'The job order moves to In progress.'],
    ]),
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
    tutorial: dialogTutorial('hold', 'Put on hold', [
      [
        'Say why work is paused',
        'For example, the job is waiting for parts or for the vehicle to return.',
      ],
      ['Put it on hold', 'Work pauses until someone selects Resume.'],
    ]),
  },
  complete: {
    title: 'Complete job order',
    description: 'The job order is locked once completed.',
    confirmLabel: 'Complete job order',
    field: { name: 'dateCompleted', label: 'Date completed', kind: 'date' },
    tutorial: dialogTutorial('complete', 'Complete job order', [
      [
        'Check the completion date',
        'Today is filled in. Choose an earlier date if work finished before today.',
      ],
      ['Complete the job order', 'It is locked once completed.'],
    ]),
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
    tutorial: dialogTutorial('cancel', 'Cancel job order', [
      [
        'Say why you’re cancelling',
        'The reason stays with the cancelled job order.',
      ],
      [
        'Cancel the job order',
        'A cancelled job order is locked and can’t be reopened.',
      ],
    ]),
  },
};

const IMMEDIATE: Record<
  ImmediateAction,
  { label: string; title: string; body: string }
> = {
  submit: {
    label: 'Submit for approval',
    title: 'Submit it for approval',
    body: 'The job order moves to For approval, and approvers see it under Awaiting my approval.',
  },
  approve: {
    label: 'Approve job order',
    title: 'Approve the job order',
    body: 'It moves to Approved so work can start. To ask for changes instead, use Return.',
  },
  resume: {
    label: 'Resume work',
    title: 'Resume work',
    body: 'The job order moves back to In progress.',
  },
  print: {
    label: 'Print job order',
    title: 'Print the job order',
    body: 'Opens the job order as a PDF in a new tab, ready to print or save.',
  },
};

const ROW_TARGET = 'job-order-row-actions';
const ROW_APPROVE_TARGET = 'job-order-row-approve';
const PRINT_TUTORIAL_ID = 'action:job-order.print';

/** One tip on the button or menu that started the action. */
function immediateTutorial(
  action: ImmediateAction,
  target: string,
  isEnabled: boolean,
) {
  const { label, title, body } = IMMEDIATE[action];
  return {
    id: `action:job-order.${action}` as const,
    label,
    steps: [{ target, title, body }],
    isRepeated: target === ROW_TARGET || target === ROW_APPROVE_TARGET,
    isEnabled,
  };
}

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

function openPdf(id: string): void {
  window.open(pdfUrl(id), '_blank', 'noopener,noreferrer');
}

/** Guards for Submit, Approve, Resume, and Print, each registered only when allowed. */
function useImmediateGuards(
  allowed: Set<string>,
  target: (action: ImmediateAction) => string,
  run: (action: ImmediateAction) => void,
) {
  const guard = (action: ImmediateAction) =>
    immediateTutorial(
      action,
      target(action),
      action === 'print' || allowed.has(action),
    );
  return {
    submit: useGuardedAction(guard('submit'), () => run('submit')),
    approve: useGuardedAction(guard('approve'), () => run('approve')),
    resume: useGuardedAction(guard('resume'), () => run('resume')),
    print: useGuardedAction(guard('print'), () => run('print')),
  };
}

/**
 * Runs a lifecycle action. Approve sends the version first shown, so an order
 * edited since is refused, even after a background refresh (AC-20.6). A 409
 * means someone else acted first: say what happened and reload the record
 * (AC-20.3). Other errors go to the caller.
 */
export function useTransition(
  order: Pick<JobOrderListItem, 'id' | 'number' | 'updatedAt'>,
  csrfToken: string,
) {
  const queryClient = useQueryClient();
  const seenVersion = useRef<string | null>(order.updatedAt);
  useEffect(() => {
    seenVersion.current ??= order.updatedAt;
  });
  async function refresh(): Promise<void> {
    await queryClient.invalidateQueries({ queryKey: jobOrderKeys.all });
    // Stock and vehicle status follow approval, start, and completion.
    void queryClient.invalidateQueries({ queryKey: ['vehicles'] });
    void queryClient.invalidateQueries({ queryKey: ['spare-parts'] });
  }
  return async function run(
    action: Transition,
    json: Record<string, string> = action === 'approve'
      ? { expectedUpdatedAt: seenVersion.current ?? order.updatedAt }
      : {},
    onSaved?: () => void,
  ): Promise<'done' | 'changed'> {
    try {
      await getBrowserApi().request<JobOrder>(
        jobOrderUrl(order.id) + '/' + action,
        { method: 'POST', json, csrfToken },
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        toast.error(error.message);
        await refresh();
        // They've been told, so the reloaded version is the one they review
        // next. The caller's render after this call keeps it.
        seenVersion.current = null;
        return 'changed';
      }
      throw error;
    }
    onSaved?.();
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
  const tutorials = useOptionalTutorials();
  const [dialog, setDialog] = useState<DialogAction | null>(null);
  const [isRenumbering, setIsRenumbering] = useState(false);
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
  const guards = useImmediateGuards(
    allowed,
    (action) => 'job-order-' + action,
    (action) => (action === 'print' ? openPdf(order.id) : void press(action)),
  );

  return (
    <div
      className="flex flex-wrap items-center gap-2"
      data-tour="job-order-actions"
    >
      {ORDER.filter((action) => allowed.has(action)).map((action) => (
        <Button
          key={action}
          data-tour={'job-order-' + action}
          variant={
            action === 'cancel' || action === 'hold' || action === 'return'
              ? 'outline'
              : 'default'
          }
          isPending={pending === action}
          disabled={pending !== null}
          onClick={(event) =>
            action in DIALOGS
              ? void press(action)
              : guards[action as ImmediateAction](event)
          }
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
      {allowed.has('changeNumber') && (
        <Button
          variant="outline"
          data-tour="job-order-changeNumber"
          disabled={pending !== null}
          onClick={() => setIsRenumbering(true)}
        >
          Change JO number
        </Button>
      )}
      <Button asChild variant="outline">
        <a
          href={pdfUrl(order.id)}
          target="_blank"
          rel="noreferrer"
          data-tour="job-order-print"
          onClick={(event) => {
            // A modifier click, or any click once the tip was seen, keeps the browser's own handling.
            if (event.metaKey || event.ctrlKey || event.shiftKey) return;
            if (!tutorials || tutorials.hasSeen(PRINT_TUTORIAL_ID)) return;
            // The guard either shows the tip or opens the PDF itself.
            event.preventDefault();
            guards.print(event);
          }}
        >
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
      {isRenumbering && (
        <ChangeNumberDialog
          order={order}
          csrfToken={csrfToken}
          onClose={() => setIsRenumbering(false)}
        />
      )}
    </div>
  );
}

/** Approval buttons and the remaining permitted workflow actions for a row. */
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
  const returnButton = useRef<HTMLButtonElement>(null);
  const detail = useQuery({
    queryKey: jobOrderKeys.detail(order.id),
    queryFn: ({ signal }) => getJobOrder(order.id, signal),
    enabled: menuOpen,
    retry: false,
  });
  const record = detail.data;
  const allowed = new Set(record?.allowedActions ?? []);
  const inline = new Set(order.approvalActions);
  const menuActions = ORDER.filter(
    (action) =>
      action !== 'cancel' &&
      allowed.has(action) &&
      !((action === 'approve' || action === 'return') && inline.has(action)),
  );
  const run = useTransition(order, csrfToken);
  const tutorials = useOptionalTutorials();
  // Checked on each open, since the menu content mounts then.
  const isPrintSeen = !tutorials || tutorials.hasSeen(PRINT_TUTORIAL_ID);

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
  const guards = useImmediateGuards(
    new Set([...allowed, ...inline]),
    (action) =>
      action === 'approve' && inline.has('approve')
        ? ROW_APPROVE_TARGET
        : ROW_TARGET,
    (action) => (action === 'print' ? openPdf(order.id) : void press(action)),
  );
  const chosen = useRef<ImmediateAction | null>(null);

  return (
    <div className="inline-flex items-center gap-1.5 align-middle">
      {inline.has('approve') && (
        <Button
          size="sm"
          data-tour={ROW_APPROVE_TARGET}
          isPending={pending === 'approve'}
          disabled={pending !== null}
          onClick={guards.approve}
        >
          {pending !== 'approve' && <Check aria-hidden />} Approve
        </Button>
      )}
      {inline.has('return') && (
        <Button
          ref={returnButton}
          size="sm"
          variant="outline"
          disabled={pending !== null}
          onClick={() => void press('return')}
        >
          <CornerUpLeft aria-hidden /> Return
        </Button>
      )}
      <DropdownMenu modal={false} open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            ref={menuButton}
            data-tour={ROW_TARGET}
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${order.number}`}
          >
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="min-w-52"
          onCloseAutoFocus={(event) => {
            // The chosen item is gone once the menu closes, so the tip points at ⋯.
            const action = chosen.current;
            if (!action) return;
            chosen.current = null;
            event.preventDefault();
            menuButton.current?.focus();
            guards[action]({ currentTarget: menuButton.current });
          }}
        >
          {!record ? (
            <DropdownMenuItem disabled>
              {detail.isError ? 'Could not load actions' : 'Loading actions…'}
            </DropdownMenuItem>
          ) : (
            <>
              {menuActions.map((action) => (
                <DropdownMenuItem
                  key={action}
                  disabled={pending !== null}
                  onSelect={() => {
                    if (action in DIALOGS) void press(action);
                    else chosen.current = action as ImmediateAction;
                  }}
                >
                  {BUTTON_LABELS[action]}
                </DropdownMenuItem>
              ))}
              {menuActions.length > 0 && <DropdownMenuSeparator />}
              {allowed.has('update') && (
                <DropdownMenuItem asChild>
                  <Link href={jobOrderUrl(order.id) + '/edit'}>
                    <Pencil aria-hidden /> Edit
                  </Link>
                </DropdownMenuItem>
              )}
              {isPrintSeen ? (
                <DropdownMenuItem asChild>
                  <a href={pdfUrl(order.id)} target="_blank" rel="noreferrer">
                    <Printer aria-hidden /> Print
                  </a>
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  onSelect={() => {
                    chosen.current = 'print';
                  }}
                >
                  <Printer aria-hidden /> Print
                </DropdownMenuItem>
              )}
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
      {dialog && (dialog === 'return' || record) && (
        <TransitionDialog
          action={dialog}
          order={record ?? order}
          run={run}
          onClose={() => setDialog(null)}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const trigger =
              dialog === 'return' && inline.has('return')
                ? returnButton.current
                : menuButton.current;
            trigger?.focus();
          }}
        />
      )}
    </div>
  );
}

/** Stock-linked lines are issued from stock when the order completes (BR-22). */
function PartsToIssue({ order }: { order: JobOrder }) {
  const lines = order.materials.filter((line) => line.sparePart);
  if (!lines.length) return null;
  return (
    <div className="space-y-2 text-sm" data-tour="transition-parts">
      <p className="font-medium">Parts issued from stock</p>
      <ul className="space-y-1">
        {lines.map((line) => (
          <li key={line.id}>
            <span className="font-mono">{line.sparePart?.code}</span>{' '}
            {line.description} · {line.quantity} {line.unit}
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground">
        Quantities already issued to this job order aren&apos;t issued again.
      </p>
    </div>
  );
}

export function TransitionDialog({
  action,
  order,
  run,
  onClose,
  onCloseAutoFocus,
}: {
  action: DialogAction;
  order: JobOrderListItem | JobOrder;
  run: ReturnType<typeof useTransition>;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const spec = DIALOGS[action];
  const isDate = spec.field.kind === 'date';
  const completionDraftKey = `ignition.job-order.completion-date.${order.id}`;
  const [value, setValue] = useState(() => {
    if (!isDate) return '';
    const draft =
      action === 'complete' && typeof window !== 'undefined'
        ? sessionStorage.getItem(completionDraftKey)
        : null;
    return draft || manilaToday();
  });
  const [opened] = useState(value);
  const today = useManilaToday();
  const dateRef = useRef<HTMLButtonElement>(null);
  const [restoreStart, setRestoreStart] = useState(false);
  const [error, setError] = useState('');
  const [problem, setProblem] = useState<{
    message: string;
    lines: string[];
  } | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const fieldId = 'transition-' + spec.field.name;

  async function confirm(): Promise<void> {
    const trimmed = value.trim();
    if (!trimmed)
      return setError(
        isDate
          ? 'Choose the date.'
          : `Enter a ${spec.field.label.toLowerCase()}.`,
      );
    const dateError = isDate && workDayError(trimmed);
    if (dateError) {
      dateRef.current?.focus();
      setError(dateError);
      return;
    }
    setError('');
    setProblem(null);
    setIsPending(true);
    try {
      const result = await run(action, { [spec.field.name]: trimmed }, () =>
        setIsSaved(true),
      );
      if (action === 'complete' && result === 'done')
        sessionStorage.removeItem(completionDraftKey);
      onClose();
    } catch (failure) {
      setIsPending(false);
      if (!(failure instanceof ApiError))
        return setProblem({
          message: 'Unable to reach Ignition. Please try again.',
          lines: [],
        });
      if (failure.code === 'JOB_ORDER_START_DATE_REQUIRED') {
        setRestoreStart(true);
        return;
      }
      const fieldError = failure.details.find(
        ({ field }) => field === spec.field.name,
      );
      if (fieldError) {
        setError(fieldError.message);
        dateRef.current?.focus();
        return;
      }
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
        min={EARLIEST_WORK_DAY}
        max={today}
        ref={dateRef}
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
      <DialogContent size="sm" onCloseAutoFocus={onCloseAutoFocus}>
        <Tutorial {...spec.tutorial} />
        <DialogHeader>
          <DialogTitle>{spec.title}</DialogTitle>
          <DialogDescription>{spec.description}</DialogDescription>
          <TutorialReplayLink
            id={spec.tutorial.id}
            className="-ml-3 self-start"
          />
        </DialogHeader>
        <DialogBody className="gap-4">
          {restoreStart && (
            <Alert variant="destructive">
              <AlertDescription>
                {'allowedActions' in order &&
                order.allowedActions.includes('update') ? (
                  <>
                    Restore the start date before completing the order.{' '}
                    <Link
                      className="font-medium underline"
                      href={jobOrderUrl(order.id) + '/edit'}
                      data-keeps-changes
                      onClick={() =>
                        sessionStorage.setItem(completionDraftKey, value)
                      }
                    >
                      Edit the start date
                    </Link>
                  </>
                ) : (
                  'Ask a colleague with permission to edit the order to restore its start date.'
                )}
              </AlertDescription>
            </Alert>
          )}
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
          {action === 'complete' && 'materials' in order && (
            <PartsToIssue order={order} />
          )}
          <div data-tour="transition-field">{input}</div>
        </DialogBody>
        <DialogFooter>
          <CancelButton disabled={isPending} onClick={onClose}>
            Go back
          </CancelButton>
          <Button
            data-tour="transition-confirm"
            variant={spec.isDestructive ? 'destructive' : 'default'}
            isPending={isPending}
            onClick={() => void confirm()}
          >
            {spec.confirmLabel}
          </Button>
        </DialogFooter>
        <UnsavedChanges
          when={value !== opened && !isSaved}
          isSaving={isPending}
        />
      </DialogContent>
    </Dialog>
  );
}
