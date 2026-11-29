import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/** The `aria-describedby` value for a control rendered inside `FormField`. */
export function describedBy(
  id: string,
  { hint, error }: { hint?: ReactNode; error?: string },
): string | undefined {
  const ids = [hint ? id + '-hint' : '', error ? id + '-error' : ''];
  return ids.filter(Boolean).join(' ') || undefined;
}

/**
 * Label above, control, then a hint or an error (DESIGN.md, Forms). Optional
 * fields say so in the label; required ones say nothing. A field's secondary
 * action (e.g. Generate) sits at the right end of the label row.
 */
export function FormField({
  id,
  label,
  optional = false,
  hint,
  error,
  action,
  className,
  children,
}: {
  id: string;
  label: string;
  optional?: boolean;
  hint?: ReactNode;
  error?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const labelElement = (
    <Label htmlFor={id} className="text-[13px]">
      {label}
      {optional && ' '}
      {optional && (
        <span className="font-normal text-subtle-foreground">(optional)</span>
      )}
    </Label>
  );
  return (
    <div className={cn('grid min-w-0 content-start gap-1.5', className)}>
      {action ? (
        <div className="-my-1 flex min-h-6 items-center justify-between gap-2">
          {labelElement}
          {action}
        </div>
      ) : (
        labelElement
      )}
      {children}
      {error ? (
        <FieldError id={id + '-error'} message={error} />
      ) : (
        hint && (
          <p id={id + '-hint'} className="text-[13px] text-subtle-foreground">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p
      id={id}
      role="alert"
      className="flex items-start gap-1.5 text-[13px] text-destructive"
    >
      <CircleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
      {message}
    </p>
  );
}

/** A titled group of fields; sections are separated by space, not rules. */
export function FormSection({
  title,
  description,
  className,
  children,
}: {
  title: string;
  description?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <fieldset className={cn('grid min-w-0 gap-4', className)}>
      <legend className="mb-3 grid gap-0.5">
        <span className="text-sm font-semibold">{title}</span>
        {description && (
          <span className="text-[13px] text-muted-foreground">
            {description}
          </span>
        )}
      </legend>
      {children}
    </fieldset>
  );
}

/** An on/off setting: label and explanation on the left, Switch on the right. */
export function SwitchField({
  id,
  label,
  description,
  children,
}: {
  id: string;
  label: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border px-4 py-3.5">
      <div className="grid gap-0.5">
        <Label htmlFor={id} className="text-sm">
          {label}
        </Label>
        <p
          id={id + '-description'}
          className="text-[13px] text-muted-foreground"
        >
          {description}
        </p>
      </div>
      {children}
    </div>
  );
}
