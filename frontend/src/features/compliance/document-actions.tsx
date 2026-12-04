'use client';

import { Download, FileText } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { filePreviewUrl, fileUrl } from './api';

const PdfPreview = dynamic(() => import('./pdf-preview'), {
  ssr: false,
  loading: () => <p role="status">Loading preview…</p>,
});

export function DocumentActions({
  document,
  viewLabel = 'View document',
  downloadLabel = 'Download',
}: {
  document: { id: string; originalName: string; mimeType: string };
  viewLabel?: string;
  downloadLabel?: string;
}) {
  const [failedImageId, setFailedImageId] = useState<string>();
  const url = fileUrl(document.id);

  return (
    <>
      <Dialog
        onOpenChange={(open) => {
          if (open) setFailedImageId(undefined);
        }}
      >
        <DialogTrigger asChild>
          <Button variant="outline" size="sm">
            <FileText aria-hidden />
            {viewLabel}
          </Button>
        </DialogTrigger>
        <DialogContent size="lg" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle className="break-all">
              {document.originalName}
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            {document.mimeType === 'application/pdf' ? (
              <PdfPreview key={url} url={url} />
            ) : failedImageId === document.id ? (
              <p role="alert">
                Preview unavailable. You can still download the document.
              </p>
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element -- Private API requests use the browser session. */
              <img
                src={filePreviewUrl(document.id)}
                crossOrigin="use-credentials"
                alt={document.originalName}
                className="max-h-[65svh] w-full object-contain"
                onError={() => setFailedImageId(document.id)}
              />
            )}
          </DialogBody>
        </DialogContent>
      </Dialog>
      <Button variant="outline" size="sm" asChild>
        <a href={url} download={document.originalName}>
          <Download aria-hidden />
          {downloadLabel}
        </a>
      </Button>
    </>
  );
}
