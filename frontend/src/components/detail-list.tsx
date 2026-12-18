import { useId } from 'react';
import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

/** The card that holds a record's read-only sections (DESIGN.md, Detail pages). */
export function DetailCard({
  className,
  children,
  ...props
}: {
  className?: string;
  children: ReactNode;
  'data-tour'?: string;
}) {
  return (
    <Card
      {...props}
      className={cn('gap-0 divide-y overflow-hidden py-0', className)}
    >
      {children}
    </Card>
  );
}

/** A titled group of label and value rows inside a DetailCard. */
export function DetailSection({
  title,
  layout = 'rows',
  className,
  children,
}: {
  title: string;
  layout?: 'rows' | 'grid';
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  const grid = layout === 'grid';
  return (
    <section
      aria-labelledby={id}
      className={cn(grid ? '@container p-5 sm:p-6' : 'py-2', className)}
    >
      <h2
        id={id}
        className={cn(
          'font-semibold',
          grid ? 'mb-4 text-base' : 'px-5 pt-3 pb-1 text-sm sm:px-6',
        )}
      >
        {title}
      </h2>
      <dl
        className={
          grid
            ? 'grid gap-x-6 gap-y-4 @2xs:grid-cols-2 [&>div]:block [&>div]:p-0 [&_dd]:mt-1'
            : undefined
        }
      >
        {children}
      </dl>
    </section>
  );
}

/**
 * One read-only field: the label on the left (above on phones), the value on
 * the right. Empty values show an em dash so a blank never looks like a bug.
 */
export function DetailRow({
  label,
  children,
}: {
  label: string;
  children?: ReactNode;
}) {
  const isEmpty =
    children === null || children === undefined || children === '';
  return (
    <div className="grid gap-1 px-5 py-2.5 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-6 sm:px-6">
      <dt className="text-[13px] text-muted-foreground sm:pt-px">{label}</dt>
      <dd
        className={cn(
          'min-w-0 break-words',
          isEmpty && 'text-subtle-foreground',
        )}
      >
        {isEmpty ? '—' : children}
      </dd>
    </div>
  );
}
