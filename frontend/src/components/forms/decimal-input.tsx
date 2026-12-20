'use client';

import { useId } from 'react';
import type { ComponentProps, JSX, ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { describedBy, FormField } from './form-field';

interface DecimalInputProps extends Omit<
  ComponentProps<'input'>,
  'value' | 'onChange' | 'type' | 'inputMode'
> {
  label: string;
  value: string;
  onChange: (value: string) => void;
  decimalPlaces?: number;
  allowOverPrecision?: boolean;
  error?: string;
  hint?: ReactNode;
  optional?: boolean;
}

/**
 * A decimal kept as the typed string, never parsed to a JS number (money,
 * liters, odometer). Keystrokes past `decimalPlaces` are ignored.
 */
export function DecimalInput({
  id,
  label,
  value,
  onChange,
  decimalPlaces = 3,
  allowOverPrecision = false,
  error,
  hint,
  optional,
  className,
  ...props
}: DecimalInputProps): JSX.Element {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  return (
    <FormField
      id={inputId}
      label={label}
      optional={optional}
      hint={hint}
      error={error}
    >
      <Input
        {...props}
        id={inputId}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={value}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy(inputId, { error, hint })}
        className={cn('font-mono tabular-nums', className)}
        onChange={(event) => {
          const next = event.currentTarget.value;
          if (
            /^-?\d*(?:\.\d*)?$/.test(next) &&
            (allowOverPrecision ||
              (next.split('.')[1]?.length ?? 0) <= decimalPlaces)
          )
            onChange(next);
        }}
      />
    </FormField>
  );
}

export function MoneyInput(
  props: Omit<DecimalInputProps, 'decimalPlaces'>,
): JSX.Element {
  return (
    <DecimalInput {...props} label={props.label + ' (PHP)'} decimalPlaces={2} />
  );
}
