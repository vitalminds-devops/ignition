'use client';

import { useId } from 'react';
import type { JSX } from 'react';
import { Progress } from '@/components/ui/progress';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { inspectionItems, resultLabels } from './api';
import type { Inspection, InspectionItem, InspectionResult } from './api';

const results = Object.keys(resultLabels) as InspectionResult[];

/**
 * The 11 inspection items as 48 px pill groups with no default answer
 * (DESIGN.md, Driver inspection toggle), with an "x of 11 answered" count.
 */
export function InspectionStep({
  value,
  onChange,
  errors = {},
}: {
  value: Partial<Inspection>;
  onChange: (item: InspectionItem, result: InspectionResult) => void;
  errors?: Partial<Record<InspectionItem, string>>;
}): JSX.Element {
  const answered = inspectionItems.filter(({ key }) => value[key]).length;
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {answered} of {inspectionItems.length} answered
        </p>
        <Progress
          aria-label="Inspection progress"
          value={(answered / inspectionItems.length) * 100}
        />
      </div>
      {inspectionItems.map(({ key, label }) => (
        <InspectionItemField
          key={key}
          label={label}
          value={value[key]}
          error={errors[key]}
          onChange={(result) => onChange(key, result)}
        />
      ))}
    </div>
  );
}

function InspectionItemField({
  label,
  value,
  error,
  onChange,
}: {
  label: string;
  value: InspectionResult | undefined;
  error?: string;
  onChange: (result: InspectionResult) => void;
}): JSX.Element {
  const id = useId();
  return (
    <div className="space-y-2">
      <p id={id} className="text-base font-medium">
        {label}
      </p>
      <ToggleGroup
        type="single"
        aria-labelledby={id}
        aria-invalid={!!error}
        aria-describedby={error ? id + '-error' : undefined}
        value={value ?? ''}
        // Pressing the chosen pill again would clear it; an answer stays chosen.
        onValueChange={(next) => next && onChange(next as InspectionResult)}
        className="grid grid-cols-3"
      >
        {results.map((result) => (
          <ToggleGroupItem
            key={result}
            value={result}
            aria-label={`${label}: ${resultLabels[result]}`}
            className={cn(
              'min-h-12 px-2',
              result === 'FOR_REPAIR' &&
                'data-[state=on]:border-warning data-[state=on]:bg-warning data-[state=on]:text-warning-foreground',
            )}
          >
            {resultLabels[result]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {error && (
        <p id={id + '-error'} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
