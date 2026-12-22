import type { OutboxError, QueuedEntry } from './outbox-store';

export class OutboxDraftError extends Error {}

export const OUTBOX_EDIT_CONFLICT =
  'This entry changed in the Outbox. Your draft is still here. Return to the Outbox to review it.';
export const OUTBOX_OFFICE_CORRECTION =
  'Keep this entry for reference or discard it. Contact the office to correct the record.';

export function recoveryAction(
  error: OutboxError | null,
): 'edit' | 'retry' | 'office' {
  if (error?.code === 'FILE_CATEGORY_MISMATCH') return 'office';
  if (error?.code !== 'CAPTURED_AT_OUT_OF_RANGE') return 'edit';
  const reason = error.details.find(
    ({ field }) => field === 'capturedAt',
  )?.code;
  return reason === 'EXPIRED' || reason === 'BEFORE_START' ? 'office' : 'retry';
}

export function outboxEditorBlock(entry: QueuedEntry): string | undefined {
  if (entry.status !== 'NEEDS_ATTENTION') return OUTBOX_EDIT_CONFLICT;
  const action = recoveryAction(entry.error);
  if (action === 'office') return OUTBOX_OFFICE_CORRECTION;
  if (action === 'retry')
    return 'Return to the Outbox and choose Retry to send the original capture.';
}
