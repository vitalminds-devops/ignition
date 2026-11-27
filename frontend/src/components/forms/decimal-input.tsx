'use client';

import { useId } from 'react';
import type { ComponentProps, JSX } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

interface DecimalInputProps extends Omit<
  ComponentProps<'input'>,
  'value' | 'onChange' | 'type' | 'inputMode'
> {
  label: string;
  value: string;
  onChange: (value: string) => void;
  decimalPlaces?: number;
  error?: string;
}

export function DecimalInput({
  id,
  label,
  value,
  onChange,
  decimalPlaces = 3,
  error,
  className,
  ...props
}: DecimalInputProps): JSX.Element {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={inputId}>{label}</Label>
      <Input
        {...props}
        id={inputId}
        type="text"
        inputMode="decimal"
        value={value}
        aria-invalid={!!error}
        aria-describedby={
          error ? inputId + '-error' : props['aria-describedby']
        }
        className={cn('h-11 bg-background', className)}
        onChange={(event) => {
          const next = event.currentTarget.value;
          if (
            /^-?\d*(?:\.\d*)?$/.test(next) &&
            (next.split('.')[1]?.length ?? 0) <= decimalPlaces
          )
            onChange(next);
        }}
      />
      {error && (
        <p id={inputId + '-error'} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function MoneyInput(
  props: Omit<DecimalInputProps, 'decimalPlaces'>,
): JSX.Element {
  return (
    <DecimalInput {...props} label={props.label + ' (PHP)'} decimalPlaces={2} />
  );
}
