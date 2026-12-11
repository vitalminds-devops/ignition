import type { JSX } from 'react';
import { StatusBadge } from '@/components/status-badge';
import { cn } from '@/lib/utils';
import { inspectionItems, resultLabels } from './api';
import type { Inspection } from './api';

/**
 * The 11 results of a trip inspection; Good stays plain text, Bad and For
 * repair are badges (DESIGN.md: no color on healthy records).
 */
export function InspectionGrid({
  inspection,
  size = 'lg',
  className,
}: {
  inspection: Inspection;
  size?: 'default' | 'lg';
  className?: string;
}): JSX.Element {
  return (
    <ul className={cn('divide-y', className)}>
      {inspectionItems.map(({ key, label }) => {
        const result = inspection[key];
        return (
          <li
            key={key}
            className="flex min-h-11 items-center justify-between gap-3"
          >
            <span>{label}</span>
            {result === 'GOOD' ? (
              <span className="text-muted-foreground">Good</span>
            ) : (
              <StatusBadge
                tone={result === 'BAD' ? 'danger' : 'warning'}
                size={size}
              >
                {resultLabels[result]}
              </StatusBadge>
            )}
          </li>
        );
      })}
    </ul>
  );
}
