import type { JSX, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** The row's element id; the prefix keeps it apart from the page behind the window. */
export function settingId(id: string): string {
  return 'setting-' + id;
}

/** A titled group of setting rows. */
export function SettingGroup({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}): JSX.Element {
  return (
    <section>
      <h3 className="text-base font-semibold">{title}</h3>
      {description && (
        <p className="text-[13px] text-muted-foreground">{description}</p>
      )}
      <ul className="mt-1.5 divide-y">{children}</ul>
    </section>
  );
}

/** One setting (DESIGN.md, Dialogs): label on the left, control or value on the right. Search moves focus to it. */
export function SettingRow({
  id,
  label,
  description,
  htmlFor,
  isStacked = false,
  children,
}: {
  id: string;
  label: ReactNode;
  description?: string;
  htmlFor?: string;
  /** Puts the control under its label on phones. */
  isStacked?: boolean;
  children: ReactNode;
}): JSX.Element {
  const Label = htmlFor ? 'label' : 'div';
  return (
    <li
      id={settingId(id)}
      tabIndex={-1}
      className={cn(
        'flex min-h-13 items-center justify-between gap-x-6 gap-y-2 rounded-sm py-2.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
        isStacked && 'max-sm:flex-col max-sm:items-stretch',
      )}
    >
      <div className="min-w-0">
        <Label htmlFor={htmlFor}>{label}</Label>
        {description && (
          <p
            id={settingId(id) + '-hint'}
            className="text-[13px] text-muted-foreground"
          >
            {description}
          </p>
        )}
      </div>
      {children}
    </li>
  );
}

export function SettingValue({
  children,
}: {
  children: ReactNode;
}): JSX.Element {
  return (
    <div className="flex min-w-0 items-center gap-2 text-right text-muted-foreground">
      {children}
    </div>
  );
}
