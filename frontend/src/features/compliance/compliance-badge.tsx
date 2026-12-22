import { StatusBadge } from '@/components/status-badge';
import { formatManilaDate } from '@/lib/formatters';
import type { ComplianceState, OverallCompliance } from './api';

function healthy(text: string) {
  return <span className="text-muted-foreground">{text}</span>;
}

function daysText(daysLeft: number): string {
  if (daysLeft === 0) return 'Expires today';
  return 'Expires in ' + daysLeft + (daysLeft === 1 ? ' day' : ' days');
}

/** One type's state as a dated fact (DESIGN.md): healthy is plain text, exceptions are badges. */
export function ComplianceStateBadge({ state }: { state: ComplianceState }) {
  const { status, endDate, daysLeft } = state;
  if (status === 'NOT_APPLICABLE') return healthy('Not applicable');
  if (status === 'ACTIVE')
    return healthy(
      endDate ? 'Valid to ' + formatManilaDate(endDate) : 'Active',
    );
  if (status === 'EXPIRING_SOON')
    return <StatusBadge tone="warning">{daysText(daysLeft ?? 0)}</StatusBadge>;
  if (status === 'EXPIRED')
    return (
      <StatusBadge tone="danger">
        {endDate ? 'Expired ' + formatManilaDate(endDate) : 'Expired'}
      </StatusBadge>
    );
  if (status === 'UPCOMING')
    return <StatusBadge tone="neutral">Upcoming</StatusBadge>;
  return <StatusBadge tone="danger">Missing</StatusBadge>;
}

const OVERALL = {
  EXPIRING_SOON: { tone: 'warning', label: 'Expiring soon' },
  EXPIRED: { tone: 'danger', label: 'Expired' },
  MISSING: { tone: 'danger', label: 'Missing' },
} as const;

/** The vehicle's overall compliance (BR-08); Compliant is healthy plain text. */
export function ComplianceBadge({ overall }: { overall: OverallCompliance }) {
  if (overall === 'COMPLIANT') return healthy('Compliant');
  const { tone, label } = OVERALL[overall];
  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}
