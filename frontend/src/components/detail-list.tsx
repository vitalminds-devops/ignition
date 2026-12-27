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

/**
 * A titled group of label and value rows inside a DetailCard. `columns={3}` is
 * the wide grid of the vehicle, job order, and user pages; `empty` replaces the
 * fields with one sentence when none of them has a value yet.
 */
export function DetailSection({
  title,
  layout = 'rows',
  columns = 2,
  empty,
  className,
  children,
}: {
  title: string;
  layout?: 'rows' | 'grid';
  columns?: 2 | 3;
  empty?: string;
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
      {empty ? (
        <p
          className={cn(
            'text-muted-foreground',
            !grid && 'px-5 py-2.5 sm:px-6',
          )}
        >
          {empty}
        </p>
      ) : (
        <dl
          className={cn(
            grid &&
              'grid gap-x-6 gap-y-4 @2xs:grid-cols-2 [&_dd]:mt-1 [&>div]:block [&>div]:p-0',
            grid &&
              columns === 3 &&
              '@xl:grid-cols-3 [&>div:not([data-wide])>dd]:font-medium',
          )}
        >
          {children}
        </dl>
      )}
    </section>
  );
}

/**
 * One read-only field: the label on the left (above on phones), the value on
 * the right. Empty values show an em dash so a blank never looks like a bug.
 * `isWide` is for long text: the full row of a grid, line breaks kept.
 */
export function DetailRow({
  label,
  isWide = false,
  children,
}: {
  label: string;
  isWide?: boolean;
  children?: ReactNode;
}) {
  const isEmpty =
    children === null || children === undefined || children === '';
  return (
    <div
      data-wide={isWide || undefined}
      className="grid gap-1 px-5 py-2.5 data-wide:col-span-full sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-6 sm:px-6"
    >
      <dt className="text-[13px] text-muted-foreground sm:pt-px">{label}</dt>
      <dd
        className={cn(
          'min-w-0 break-words',
          isWide && 'max-w-[68ch] whitespace-pre-wrap',
          isEmpty && 'text-subtle-foreground',
        )}
      >
        {isEmpty ? '—' : children}
      </dd>
    </div>
  );
}
