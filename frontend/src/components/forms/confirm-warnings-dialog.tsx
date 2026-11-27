'use client';

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useRef, useState } from 'react';
import type { JSX } from 'react';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-client';
import type { ApiErrorDetail } from '@/lib/api-client';

interface Confirmation<T> {
  body: T;
  warnings: (ApiErrorDetail & { code: string })[];
}

export function useWarningConfirmation<T extends object>(
  save: (body: T & { confirmWarnings?: string[] }) => Promise<void>,
): {
  submit: (body: T) => Promise<void>;
  confirmation: Confirmation<T> | null;
  confirm: () => Promise<void>;
  cancel: () => void;
} {
  const [confirmation, setConfirmation] = useState<Confirmation<T> | null>(
    null,
  );
  return {
    confirmation,
    cancel: () => setConfirmation(null),
    async submit(body) {
      const snapshot = structuredClone(body);
      try {
        await save(snapshot);
      } catch (error) {
        if (
          !(error instanceof ApiError) ||
          error.status !== 422 ||
          error.code !== 'CONFIRMATION_REQUIRED'
        )
          throw error;
        const warnings = error.details.flatMap((detail) =>
          detail.code ? [{ ...detail, code: detail.code }] : [],
        );
        if (!warnings.length) throw error;
        setConfirmation({ body: snapshot, warnings });
      }
    },
    async confirm() {
      if (!confirmation) return;
      await save({
        ...confirmation.body,
        confirmWarnings: [
          ...new Set(confirmation.warnings.map(({ code }) => code)),
        ],
      });
      setConfirmation(null);
    },
  };
}

export function ConfirmWarningsDialog({
  warnings,
  onConfirm,
  onCancel,
  onError,
}: {
  warnings: readonly ApiErrorDetail[] | null;
  onConfirm: () => Promise<void>;
  onCancel: () => void;
  onError: (error: unknown) => void;
}): JSX.Element {
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  async function confirm(): Promise<void> {
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    try {
      await onConfirm();
    } catch (error) {
      onError(error);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }
  return (
    <AlertDialog
      open={!!warnings}
      onOpenChange={(open) => {
        if (!open && !pending) onCancel();
      }}
    >
      <AlertDialogContent
        className="max-h-[90dvh] overflow-y-auto"
        onEscapeKeyDown={(event) => {
          if (submitting.current) event.preventDefault();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Review warnings</AlertDialogTitle>
          <AlertDialogDescription>
            Check these warnings before saving.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="list-disc space-y-1 pl-5">
          {warnings?.map(({ field, code, message }, index) => (
            <li key={`${field}-${code}-${index}`}>{message}</li>
          ))}
        </ul>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Go back</AlertDialogCancel>
          <Button disabled={pending} onClick={() => void confirm()}>
            {pending ? 'Saving…' : 'Confirm and save'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
