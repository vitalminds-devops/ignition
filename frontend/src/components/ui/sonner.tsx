'use client';

import {
  CircleCheckIcon,
  CircleXIcon,
  InfoIcon,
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
        'toaster group [--border-radius:calc(var(--radius)*1.6)] [--normal-bg:var(--popover)] [--normal-border:var(--border)] [--normal-text:var(--popover-foreground)]',
        className,
      )}
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <CircleXIcon className="size-4 text-status-red" />,
        loading: <Spinner />,
      }}
      toastOptions={{
        ...toastOptions,
        classNames: {
          toast: 'gap-3! px-5! shadow-overlay!',
          // Sonner pins the close button to the top-left corner; keep it inline on the right.
          closeButton:
            'static! order-last ml-auto! size-6! shrink-0 transform-none! rounded-md! border-0! bg-transparent! text-muted-foreground hover:bg-muted! hover:text-foreground [&_svg]:size-3.5',
          ...toastOptions?.classNames,
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
