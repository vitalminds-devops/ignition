import { useId } from 'react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** The card that holds a record's read-only sections (DESIGN.md, Detail pages). */
export function DetailCard({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'divide-y overflow-hidden rounded-xl border bg-card shadow-surface',
        className,
      )}
    >
      {children}
    </div>
  );
}

/** A titled group of label and value rows inside a DetailCard. */
export function DetailSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="py-2">
      <h2 id={id} className="px-5 pt-3 pb-1 text-sm font-semibold sm:px-6">
        {title}
      </h2>
      <dl>{children}</dl>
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
