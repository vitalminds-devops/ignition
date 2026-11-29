import * as React from 'react';
import { cn } from '@/lib/utils';

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'flex field-sizing-content min-h-16 w-full rounded-2xl border border-transparent bg-fill px-4 py-2.5 text-base transition-[color,background-color,border-color,box-shadow] duration-150 ease-smooth outline-none placeholder:text-subtle-foreground hover:bg-fill-hover focus-visible:border-subtle-foreground focus-visible:bg-background focus-visible:ring-[3px] focus-visible:ring-ring/12 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger aria-invalid:bg-danger-tint md:text-sm',
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
