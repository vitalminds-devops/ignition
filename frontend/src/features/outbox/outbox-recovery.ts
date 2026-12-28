import type { OutboxError, QueuedEntry } from './outbox-store';

/** The server kept failing on this entry (AC-42.7). */
export const SERVER_ERROR = 'SERVER_ERROR';

export class OutboxDraftError extends Error {}

export const OUTBOX_EDIT_CONFLICT =
  'This entry changed in the Outbox. Your draft is still here. Return to the Outbox to review it.';
export const OUTBOX_OFFICE_CORRECTION =
  'Keep this entry for reference or discard it. Contact the office to correct the record.';

export function recoveryAction(
  error: OutboxError | null,
): 'edit' | 'retry' | 'office' {
  if (error?.code === 'FILE_CATEGORY_MISMATCH') return 'office';
  // Already saved with other details, so sending an edited copy would add a second record.
  if (error?.code === 'IDEMPOTENCY_KEY_REUSED') return 'office';
  // The record may have been saved, so only the same attempt is safe.
  if (error?.code === SERVER_ERROR) return 'retry';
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
