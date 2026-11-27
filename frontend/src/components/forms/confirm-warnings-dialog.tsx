'use client';

import { AlertDialog } from 'radix-ui';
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
    <AlertDialog.Root
      open={!!warnings}
      onOpenChange={(open) => {
        if (!open && !pending) onCancel();
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <AlertDialog.Content className="fixed inset-x-4 top-1/2 z-50 mx-auto max-w-md -translate-y-1/2 space-y-4 rounded-lg border bg-card p-6 shadow-lg">
          <AlertDialog.Title className="text-lg font-semibold">
            Review warnings
          </AlertDialog.Title>
          <AlertDialog.Description>
            Check these warnings before saving.
          </AlertDialog.Description>
          <ul className="list-disc space-y-1 pl-5">
            {warnings?.map(({ field, code, message }, index) => (
              <li key={`${field}-${code}-${index}`}>{message}</li>
            ))}
          </ul>
          <div className="flex flex-wrap justify-end gap-2">
            <AlertDialog.Cancel asChild>
              <Button variant="outline" disabled={pending}>
                Go back
              </Button>
            </AlertDialog.Cancel>
            <Button disabled={pending} onClick={() => void confirm()}>
              {pending ? 'Saving…' : 'Confirm and save'}
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
