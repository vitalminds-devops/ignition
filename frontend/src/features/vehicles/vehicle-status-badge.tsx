import { StatusBadge } from '@/components/status-badge';
import { vehicleStatusLabels } from './api';
import type { VehicleStatus } from './api';

/** DESIGN.md: Available is healthy and gets no badge; other statuses are neutral lifecycle states. */
export function VehicleStatusBadge({
  status,
}: {
  status: VehicleStatus | null;
}) {
  if (!status) return <span className="text-muted-foreground">—</span>;
  const label = vehicleStatusLabels[status];
  if (status === 'AVAILABLE')
    return <span className="text-muted-foreground">{label}</span>;
  return <StatusBadge tone="neutral">{label}</StatusBadge>;
}
