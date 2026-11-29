import * as React from 'react';
import { cn } from '@/lib/utils';

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'h-11 w-full min-w-0 rounded-full sm:h-10 border border-transparent bg-fill px-4 py-1 text-base transition-[color,background-color,border-color,box-shadow] duration-150 ease-smooth outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-subtle-foreground hover:bg-fill-hover disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
        'focus-visible:border-subtle-foreground focus-visible:bg-background focus-visible:ring-[3px] focus-visible:ring-ring/12',
        'aria-invalid:border-danger aria-invalid:bg-danger-tint',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
