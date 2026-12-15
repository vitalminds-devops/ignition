import { ForbiddenState } from '@/components/page-states';
import { AuditLog } from '@/features/audit/audit-log';
import { requireSession } from '@/features/auth/server-session';
import { createAbility } from '@/features/shell/navigation';

export default async function AuditLogPage() {
  const { rules } = await requireSession('office');
  if (!createAbility(rules).can('read', 'AuditLog')) return <ForbiddenState />;
  return <AuditLog />;
}
