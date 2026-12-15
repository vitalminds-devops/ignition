import type { ReactNode } from 'react';

const numberFormat = new Intl.NumberFormat('en-PH');

export function RecordListHeading({
  title,
  total,
  description,
  children,
}: {
  title: string;
  total: number | undefined;
  description: string;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="min-h-5 text-sm font-medium tabular-nums" role="status">
          {total === undefined
            ? null
            : `${numberFormat.format(total)} total ${total === 1 ? 'record' : 'records'}`}
        </p>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </header>
  );
}
