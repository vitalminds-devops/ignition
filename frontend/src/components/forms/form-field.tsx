import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError as ShadcnFieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import { cn } from '@/lib/utils';

// Ignition's form layer on shadcn's Field primitives (DESIGN.md, Forms). It fixes the
// label size, "(optional)" marker, hint-or-error line, and ids for aria-describedby.

/** The `aria-describedby` value for a control rendered inside `FormField`. */
export function describedBy(
  id: string,
  { hint, error }: { hint?: ReactNode; error?: string },
): string | undefined {
  const ids = [hint ? id + '-hint' : '', error ? id + '-error' : ''];
  return ids.filter(Boolean).join(' ') || undefined;
}

/**
 * Label above, control, then a hint or an error. Optional fields say so in the
 * label; required ones say nothing. A field's secondary action (e.g. Generate)
 * sits at the right end of the label row.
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
    <FieldLabel htmlFor={id} className="text-[13px]">
      {label}
      {optional && ' '}
      {optional && (
        <span className="font-normal text-subtle-foreground">(optional)</span>
      )}
    </FieldLabel>
  );
  return (
    <Field className={cn('min-w-0 content-start gap-1.5', className)}>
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
        hint && <FieldDescription id={id + '-hint'}>{hint}</FieldDescription>
      )}
    </Field>
  );
}

/** An announced field error with an icon; renders nothing without a message. */
export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <ShadcnFieldError id={id} className="flex items-start gap-1.5">
      <CircleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
      {message}
    </ShadcnFieldError>
  );
}

/** A titled group of fields; sections are separated by space, not rules. */
export function FormSection({
  title,
  description,
  className,
  children,
  'data-tour': tour,
}: {
  title: string;
  description?: string;
  className?: string;
  children: ReactNode;
  'data-tour'?: string;
}) {
  return (
    <FieldSet className={cn('min-w-0 gap-4', className)} data-tour={tour}>
      {/* A legend isn't a flex item, so the fieldset gap skips it; its margin sets the space below. */}
      <FieldLegend className={description ? 'mb-1' : 'mb-4'}>
        {title}
      </FieldLegend>
      {description && (
        <FieldDescription className="[[data-variant=legend]+&]:mt-0">
          {description}
        </FieldDescription>
      )}
      {children}
    </FieldSet>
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
    <Field
      orientation="horizontal"
      className="items-start justify-between gap-4 rounded-lg border px-4 py-3.5"
    >
      <FieldContent className="gap-0.5">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <FieldDescription id={id + '-description'}>
          {description}
        </FieldDescription>
      </FieldContent>
      {children}
    </Field>
  );
}
