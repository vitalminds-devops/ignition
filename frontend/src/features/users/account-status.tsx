import { StatusBadge } from '@/components/status-badge';

/** An account's sign-in status: Active (done tone) or Inactive (neutral). */
export function AccountStatus({ isActive }: { isActive: boolean }) {
  return isActive ? (
    <StatusBadge tone="done">Active</StatusBadge>
  ) : (
    <StatusBadge tone="neutral" icon="off">
      Inactive
    </StatusBadge>
  );
}
