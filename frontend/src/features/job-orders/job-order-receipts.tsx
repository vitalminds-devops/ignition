'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Trash2, Upload } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { toast } from 'sonner';
import {
  allowedUploadTypes,
  describeUploadRule,
  uploadFile,
} from '@/components/forms/file-upload';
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
import {
  Attachment,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
  AttachmentTrigger,
} from '@/components/ui/attachment';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { fileUrl } from '@/features/compliance/api';
import { DocumentActions } from '@/features/compliance/document-actions';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { formatManilaDate } from '@/lib/formatters';
import { cn } from '@/lib/utils';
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
    : 'Unable to reach Ignition. Please try again.';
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
    <section
      aria-labelledby="receipts-heading"
      className="space-y-3"
      data-tour="job-order-receipts"
    >
      <h2 id="receipts-heading" className="text-base font-semibold">
        Receipts
      </h2>
      {receipts.isPending ? (
        <Skeleton className="h-24 w-full rounded-xl" />
      ) : receipts.isError ? (
        <ErrorState retry={() => void receipts.refetch()} />
      ) : receipts.data.length === 0 && !canAttach ? (
        <EmptyState title="No receipts yet." />
      ) : receipts.data.length === 0 ? null : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {receipts.data.map((receipt) => (
            <li key={receipt.id} className="min-w-0">
              <Attachment className="w-full shadow-surface">
                <AttachmentMedia
                  variant={receipt.file.hasThumbnail ? 'image' : 'icon'}
                >
                  {receipt.file.hasThumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element -- private, session-authenticated API image
                    <img src={fileUrl(receipt.file.id) + '/thumbnail'} alt="" />
                  ) : (
                    <FileText aria-hidden />
                  )}
                </AttachmentMedia>
                <AttachmentContent>
                  <AttachmentTitle>{receipt.file.originalName}</AttachmentTitle>
                  <AttachmentDescription>
                    {formatManilaDate(receipt.createdAt)} ·{' '}
                    {receipt.uploadedBy.name}
                  </AttachmentDescription>
                </AttachmentContent>
                {canRemove && (
                  <AttachmentActions>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove ${receipt.file.originalName}`}
                      onClick={() => setRemoving(receipt)}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </AttachmentActions>
                )}
                <AttachmentActions className="w-full flex-wrap gap-2">
                  <DocumentActions
                    document={receipt.file}
                    viewLabel="View receipt"
                  />
                </AttachmentActions>
              </Attachment>
            </li>
          ))}
        </ul>
      )}
      {canAttach && (
        <AttachReceipts url={url} csrfToken={csrfToken} onDone={refresh} />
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
  const [isDragging, setIsDragging] = useState(false);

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

  function drop(event: DragEvent<HTMLDivElement>): void {
    event.preventDefault();
    setIsDragging(false);
    const files = Array.from(event.dataTransfer.files);
    if (files.length && !isUploading) void attach(files);
  }

  return (
    <div className="grid gap-1.5">
      <input
        ref={input}
        id={inputId}
        type="file"
        multiple
        accept={allowedUploadTypes(CATEGORY)}
        aria-label="Receipt files"
        aria-describedby={inputId + '-hint'}
        className="sr-only"
        disabled={isUploading}
        onChange={(event) =>
          void attach(Array.from(event.currentTarget.files ?? []))
        }
      />
      <Attachment
        state={isUploading ? 'uploading' : 'idle'}
        className={cn(
          'w-full border-input bg-fill/40 [:focus-visible+&]:border-subtle-foreground [:focus-visible+&]:ring-[3px] [:focus-visible+&]:ring-ring/12',
          isDragging && 'border-foreground bg-fill',
        )}
        onDragOver={(event) => {
          event.preventDefault();
          if (!isUploading) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={drop}
      >
        <AttachmentMedia className="bg-card">
          {isUploading ? <Spinner /> : <Upload aria-hidden />}
        </AttachmentMedia>
        <AttachmentContent>
          <AttachmentTitle>
            {isUploading ? 'Attaching receipts' : 'Attach receipts'}
          </AttachmentTitle>
          <AttachmentDescription>
            {isDragging
              ? 'Release to upload'
              : 'Choose files or drop them here'}
          </AttachmentDescription>
        </AttachmentContent>
        {!isUploading && (
          <AttachmentTrigger asChild>
            <label htmlFor={inputId} aria-hidden className="cursor-pointer" />
          </AttachmentTrigger>
        )}
      </Attachment>
      <p id={inputId + '-hint'} className="text-[13px] text-subtle-foreground">
        {describeUploadRule(CATEGORY)} Up to {MAX_FILES} at a time.
      </p>
    </div>
  );
}
