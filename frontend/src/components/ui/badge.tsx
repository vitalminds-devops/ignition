import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { Slot } from 'radix-ui';

const badgeVariants = cva(
  'inline-flex h-6 w-fit shrink-0 items-center justify-center gap-1.5 overflow-hidden rounded-full border border-transparent px-2.5 text-xs font-medium whitespace-nowrap transition-[color,background-color,box-shadow] duration-200 ease-smooth focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/15 aria-invalid:border-destructive [&>svg]:pointer-events-none [&>svg]:size-3',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground [a&]:hover:bg-primary/90',
        secondary:
          'bg-secondary text-secondary-foreground [a&]:hover:bg-fill-hover',
        destructive: 'bg-destructive text-white [a&]:hover:bg-destructive/90',
        outline:
          'border-border text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground',
        ghost: '[a&]:hover:bg-accent [a&]:hover:text-accent-foreground',
        link: 'text-primary underline-offset-4 [a&]:hover:underline',
        // Status tones (DESIGN.md, Status tones): always pair with an icon and words.
        danger: 'border-danger-line bg-danger-tint font-semibold text-danger',
        warning: 'border-warning-line bg-warning-tint text-warning',
        info: 'border-info-line bg-info-tint text-info',
        success: 'border-success-line bg-success-tint text-success',
        neutral: 'bg-fill text-muted-foreground',
      },
      size: {
        default: '',
        // Driver pages: larger, and Danger turns solid to read in direct sun.
        lg: 'h-7 gap-2 px-3 text-sm font-semibold [&>svg]:size-3.5 data-[variant=danger]:border-danger data-[variant=danger]:bg-danger data-[variant=danger]:text-white',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

function Badge({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  ...props
}: React.ComponentProps<'span'> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'span';

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
