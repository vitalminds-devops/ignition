import type { FieldPath, FieldValues, UseFormSetError } from 'react-hook-form';
import { toast } from 'sonner';
import { ApiError } from '@/lib/api-client';

export function showFormError<T extends FieldValues>(
  error: unknown,
  fields: readonly FieldPath<T>[],
  setError: UseFormSetError<T>,
  focus?: (field: FieldPath<T>) => void,
): void {
  if (!(error instanceof ApiError)) {
    toast.error('Unable to reach Ignition. Please try again.');
    return;
  }
  let unassigned = error.details.length === 0;
  let shouldFocus = true;
  for (const detail of error.details) {
    const field = fields.find((name) => name === detail.field);
    if (!field) {
      unassigned = true;
      continue;
    }
    setError(
      field,
      { type: 'server', message: detail.message },
      { shouldFocus: shouldFocus && !focus },
    );
    if (shouldFocus) focus?.(field);
    shouldFocus = false;
  }
  if (unassigned)
    toast.error(error.message, {
      description: error.requestId
        ? 'Request ID ' + error.requestId
        : undefined,
    });
}
