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
import { cn } from '@/lib/utils';

/** Photo requests use the file API, which checks permission on the wash. */
export function CarWashPhoto({
  photo,
  className,
}: {
  photo: FileRef;
  className?: string;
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
        <DialogHeader>
          <DialogTitle>Wash photo</DialogTitle>
        </DialogHeader>
        {/* eslint-disable-next-line @next/next/no-img-element -- private API file uses the browser session cookie */}
        <img
          crossOrigin="use-credentials"
          src={filePreviewUrl(photo.id)}
          alt="Car wash photo"
          className="max-h-[65vh] w-full rounded-md object-contain"
        />
      </DialogContent>
    </Dialog>
  );
}
