'use client';

import type { JSX } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { filePreviewUrl, fileUrl } from '@/features/compliance/api';
import type { FileRef } from '@/features/drivers/api';
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import type { TutorialRegistration } from '@/features/tutorials/tutorial-model';
import { Tutorial } from '@/features/tutorials/tutorial-provider';
import { cn } from '@/lib/utils';

/** Office photo viewers (car washes, checklist odometer readings), on `data-tour="photo-view"`. */
export const PHOTO_VIEW_TUTORIAL: TutorialRegistration = {
  id: 'action:photo.view',
  label: 'View photo',
  steps: [
    {
      target: 'photo-view',
      title: 'Check the photo',
      body: 'This is the photo as the driver took it. Close this to go back; nothing changes.',
    },
  ],
};

/**
 * Photo requests use the file API, which checks permission on the wash.
 * `hasTutorial` opts office pages in to the photo view tutorial.
 */
export function CarWashPhoto({
  photo,
  className,
  hasTutorial = false,
}: {
  photo: FileRef;
  className?: string;
  hasTutorial?: boolean;
}): JSX.Element {
  const url = fileUrl(photo.id);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label="View wash photo"
          className={cn(
            'size-12 shrink-0 overflow-hidden rounded-md border focus-visible:outline-2 focus-visible:outline-offset-2',
            className,
          )}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- private API file uses the browser session cookie */}
          <img
            crossOrigin="use-credentials"
            src={
              photo.hasThumbnail ? url + '/thumbnail' : filePreviewUrl(photo.id)
            }
            alt=""
            loading="lazy"
            className="size-full object-cover"
            onError={(event) => {
              const previewUrl = filePreviewUrl(photo.id);
              if (event.currentTarget.src !== previewUrl)
                event.currentTarget.src = previewUrl;
            }}
          />
        </button>
      </DialogTrigger>
      <DialogContent size="lg" aria-describedby={undefined}>
        {hasTutorial && <Tutorial {...PHOTO_VIEW_TUTORIAL} />}
        <DialogHeader>
          <DialogTitle>Wash photo</DialogTitle>
          {hasTutorial && (
            <TutorialReplayLink
              id={PHOTO_VIEW_TUTORIAL.id}
              className="-ml-3 self-start"
            />
          )}
        </DialogHeader>
        {/* eslint-disable-next-line @next/next/no-img-element -- private API file uses the browser session cookie */}
        <img
          data-tour="photo-view"
          crossOrigin="use-credentials"
          src={filePreviewUrl(photo.id)}
          alt="Car wash photo"
          className="max-h-[65vh] w-full rounded-md object-contain"
        />
      </DialogContent>
    </Dialog>
  );
}
