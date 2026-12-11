import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/**
 * A vehicle plate drawn like the real plate (DESIGN.md, Plate chip). Use it only
 * for real plates and the "Ignition" wordmark.
 */
export function PlateChip({
  size = 'default',
  className,
  ...props
}: ComponentProps<'span'> & { size?: 'default' | 'lg' }) {
  return (
    <span
      data-slot="plate-chip"
      className={cn(
        'inline-flex w-fit shrink-0 items-center border-foreground bg-card font-mono font-semibold whitespace-nowrap text-foreground',
        size === 'lg'
          ? 'h-10 rounded-[6px] border-2 px-3 text-xl tracking-[0.04em]'
          : 'h-6 rounded-[4px] border-[1.5px] px-[7px] text-[13px] tracking-[0.06em]',
        className,
      )}
      {...props}
    />
  );
}
