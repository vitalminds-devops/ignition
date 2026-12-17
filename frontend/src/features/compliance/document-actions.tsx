'use client';

import { Download, FileText } from 'lucide-react';
import dynamic from 'next/dynamic';
import { Fragment, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ButtonGroup } from '@/components/ui/button-group';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import type { TutorialRegistration } from '@/features/tutorials/tutorial-model';
import { Tutorial } from '@/features/tutorials/tutorial-provider';
import { useGuardedAction } from '@/features/tutorials/use-guarded-action';
import { filePreviewUrl, fileUrl } from './api';

const PdfPreview = dynamic(() => import('./pdf-preview'), {
  ssr: false,
  loading: () => <p role="status">Loading preview…</p>,
});

const VIEW_TUTORIAL: TutorialRegistration = {
  id: 'action:document.view',
  label: 'View document',
  steps: [
    {
      target: 'document-preview',
      title: 'Check the document',
      body: 'A PDF shows one page at a time. To keep a copy, close this and use Download.',
    },
  ],
};

/** One per row, so a menu replay only explains (`isRepeated`). */
const DOWNLOAD_TUTORIAL: TutorialRegistration & { isRepeated: true } = {
  id: 'action:document.download',
  label: 'Download document',
  isRepeated: true,
  steps: [
    {
      target: 'document-download',
      title: 'Download the original',
      body: 'Saves the file exactly as it was uploaded, for printing or sending.',
    },
  ],
};

/**
 * View and Download for a stored file. `hasTutorials` opts the area in to the
 * shared view and download tutorials (compliance documents and licenses).
 * With `label`, the pair is one split button: the label views the file and an
 * icon downloads it; `viewLabel` and `downloadLabel` stay their accessible names.
 */
export function DocumentActions({
  document,
  label,
  viewLabel = 'View document',
  downloadLabel = 'Download',
  hasTutorials = false,
}: {
  document: { id: string; originalName: string; mimeType: string };
  label?: string;
  viewLabel?: string;
  downloadLabel?: string;
  hasTutorials?: boolean;
}) {
  const [failedImageId, setFailedImageId] = useState<string>();
  const url = fileUrl(document.id);
  const Wrapper = label ? ButtonGroup : Fragment;

  return (
    <Wrapper>
      <Dialog
        onOpenChange={(open) => {
          if (open) setFailedImageId(undefined);
        }}
      >
        <DialogTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            aria-label={label ? viewLabel : undefined}
          >
            <FileText aria-hidden />
            {label ?? viewLabel}
          </Button>
        </DialogTrigger>
        <DialogContent size="lg" aria-describedby={undefined}>
          {hasTutorials && <Tutorial {...VIEW_TUTORIAL} />}
          <DialogHeader>
            <DialogTitle className="break-all">
              {document.originalName}
            </DialogTitle>
            {hasTutorials && (
              <TutorialReplayLink
                id={VIEW_TUTORIAL.id}
                className="-ml-3 self-start"
              />
            )}
          </DialogHeader>
          <DialogBody data-tour="document-preview">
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
      {hasTutorials ? (
        <GuardedDownload
          url={url}
          label={downloadLabel}
          isIconOnly={Boolean(label)}
        />
      ) : (
        <Button variant="outline" size={label ? 'icon-sm' : 'sm'} asChild>
          <a
            href={url}
            aria-label={label ? downloadLabel : undefined}
            title={label ? downloadLabel : undefined}
          >
            <Download aria-hidden />
            {!label && downloadLabel}
          </a>
        </Button>
      )}
    </Wrapper>
  );
}

function GuardedDownload({
  url,
  label,
  isIconOnly,
}: {
  url: string;
  label: string;
  isIconOnly: boolean;
}) {
  const download = useGuardedAction(DOWNLOAD_TUTORIAL, () =>
    window.location.assign(url),
  );
  return (
    <Button variant="outline" size={isIconOnly ? 'icon-sm' : 'sm'} asChild>
      <a
        href={url}
        aria-label={isIconOnly ? label : undefined}
        title={isIconOnly ? label : undefined}
        data-tour="document-download"
        onClick={(event) => {
          // A modifier click keeps the browser's own handling (a new tab or window).
          if (event.metaKey || event.ctrlKey || event.shiftKey) return;
          // The guard either shows the tip or starts the download itself.
          event.preventDefault();
          download(event);
        }}
      >
        <Download aria-hidden />
        {!isIconOnly && label}
      </a>
    </Button>
  );
}
