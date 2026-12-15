import { StatusBadge } from '@/components/status-badge';
import { JOB_ORDER_STATUSES } from './api';
import type { JobOrderStatus } from './api';

export function JobOrderStatusBadge({ status }: { status: JobOrderStatus }) {
  const { label, tone, icon } = JOB_ORDER_STATUSES[status];
  return (
    <StatusBadge tone={tone} icon={icon}>
      {label}
    </StatusBadge>
  );
}
