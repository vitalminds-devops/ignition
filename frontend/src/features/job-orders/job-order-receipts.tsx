'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Trash2, Upload } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { allowedUploadTypes, uploadFile } from '@/components/forms/file-upload';
import { EmptyState, ErrorState } from '@/components/page-states';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { fileUrl } from '@/features/compliance/api';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { formatManilaDate } from '@/lib/formatters';
import { jobOrderKeys, jobOrderUrl } from './api';
import type { JobOrder } from './api';

const MAX_FILES = 10;
const CATEGORY = 'JOB_ORDER_RECEIPT';

export interface Receipt {
  id: string;
  file: {
    id: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    hasThumbnail: boolean;
  };
  uploadedBy: { id: string; name: string };
  createdAt: string;
}

function errorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : 'Unable to reach VMS. Please try again.';
}

/** US-22: receipts on a job order; upload 1–10 at once, all or nothing. */
export function JobOrderReceipts({
  order,
  csrfToken,
}: {
  order: JobOrder;
  csrfToken: string;
}) {
  const queryClient = useQueryClient();
  const url = jobOrderUrl(order.id) + '/receipts';
  const receipts = useQuery({
    queryKey: [...jobOrderKeys.detail(order.id), 'receipts'],
    queryFn: ({ signal }) =>
      getBrowserApi().request<Receipt[]>(url, { signal }),
    retry: false,
  });
  const canAttach = order.allowedActions.includes('attachReceipt');
  const canRemove = order.allowedActions.includes('removeReceipt');
  const [removing, setRemoving] = useState<Receipt | null>(null);

  async function refresh(): Promise<void> {
    await queryClient.invalidateQueries({
      queryKey: jobOrderKeys.detail(order.id),
    });
  }

  async function remove(receipt: Receipt): Promise<void> {
    try {
      await toast
        .promise(
          getBrowserApi().request<void>(url + '/' + receipt.id, {
            method: 'DELETE',
            csrfToken,
          }),
          {
            loading: 'Removing receipt…',
            success: 'Receipt removed',
            error: errorMessage,
          },
        )
        .unwrap();
    } catch {
      return; // The toast shows the error.
    }
    await refresh();
  }

  return (
    <section aria-labelledby="receipts-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="receipts-heading" className="text-base font-semibold">
          Receipts
        </h2>
        {canAttach && (
          <AttachReceipts url={url} csrfToken={csrfToken} onDone={refresh} />
        )}
      </div>
      {receipts.isPending ? (
        <Skeleton className="h-24 w-full rounded-xl" />
      ) : receipts.isError ? (
        <ErrorState retry={() => void receipts.refetch()} />
      ) : receipts.data.length === 0 ? (
        <EmptyState title="No receipts yet." />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {receipts.data.map((receipt) => (
            <li
              key={receipt.id}
              className="flex min-w-0 items-center gap-3 rounded-xl border bg-card p-3 shadow-surface"
            >
              {receipt.file.hasThumbnail ? (
                // eslint-disable-next-line @next/next/no-img-element -- private, session-authenticated API image
                <img
                  src={fileUrl(receipt.file.id) + '/thumbnail'}
                  alt=""
                  className="size-12 shrink-0 rounded-md object-cover"
                />
              ) : (
                <FileText
                  aria-hidden
                  className="size-12 shrink-0 p-2 text-muted-foreground"
                />
              )}
              <div className="min-w-0 flex-1">
                <a
                  href={fileUrl(receipt.file.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="block truncate font-medium hover:underline"
                >
                  {receipt.file.originalName}
                </a>
                <p className="text-[13px] text-muted-foreground">
                  {formatManilaDate(receipt.createdAt)} ·{' '}
                  {receipt.uploadedBy.name}
                </p>
              </div>
              {canRemove && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove ${receipt.file.originalName}`}
                  onClick={() => setRemoving(receipt)}
                >
                  <Trash2 aria-hidden />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <AlertDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this receipt?</AlertDialogTitle>
            <AlertDialogDescription>
              {removing?.file.originalName} is removed from the job order.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep receipt</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (removing) void remove(removing);
              }}
            >
              Remove receipt
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function AttachReceipts({
  url,
  csrfToken,
  onDone,
}: {
  url: string;
  csrfToken: string;
  onDone: () => Promise<void>;
}) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);

  async function attach(files: File[]): Promise<void> {
    if (files.length > MAX_FILES) {
      toast.error(`Choose up to ${MAX_FILES} receipts at a time.`);
      return;
    }
    setIsUploading(true);
    const controller = new AbortController();
    try {
      const fileIds = await Promise.all(
        files.map((file) =>
          uploadFile(file, {
            category: CATEGORY,
            csrfToken,
            signal: controller.signal,
            onProgress: () => undefined,
          }),
        ),
      );
      await getBrowserApi().request(url, {
        method: 'POST',
        json: { fileIds },
        csrfToken,
      });
      toast.success(
        fileIds.length === 1
          ? 'Receipt attached'
          : `${fileIds.length} receipts attached`,
      );
      await onDone();
    } catch (error) {
      controller.abort();
      toast.error(errorMessage(error));
    } finally {
      setIsUploading(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <>
      <input
        ref={input}
        id={inputId}
        type="file"
        multiple
        accept={allowedUploadTypes(CATEGORY)}
        aria-label="Receipt files"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) =>
          void attach(Array.from(event.currentTarget.files ?? []))
        }
      />
      <Button
        variant="outline"
        isPending={isUploading}
        onClick={() => input.current?.click()}
      >
        <Upload aria-hidden /> Attach receipts
      </Button>
    </>
  );
}
