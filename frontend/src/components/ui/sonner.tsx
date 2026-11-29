'use client';

import {
  CircleCheckIcon,
  InfoIcon,
  OctagonXIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import { Toaster as Sonner, type ToasterProps } from 'sonner';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';

// shadcn's Toaster reads the theme from next-themes; VMS is light only, so it is fixed.
const Toaster = ({ className, toastOptions, ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      className={cn(
        'toaster group [--border-radius:var(--radius)] [--normal-bg:var(--popover)] [--normal-border:var(--border)] [--normal-text:var(--popover-foreground)]',
        className,
      )}
      icons={{
        success: <CircleCheckIcon className="size-4 text-status-green" />,
        info: <InfoIcon className="size-4 text-status-blue" />,
        warning: <TriangleAlertIcon className="size-4 text-status-amber" />,
        error: <OctagonXIcon className="size-4 text-status-red" />,
        loading: <Spinner />,
      }}
      toastOptions={{
        ...toastOptions,
        classNames: { toast: 'shadow-overlay!', ...toastOptions?.classNames },
      }}
      {...props}
    />
  );
};

export { Toaster };
