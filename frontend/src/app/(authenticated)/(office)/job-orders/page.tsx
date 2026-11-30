import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { JobOrdersList } from '@/features/job-orders/job-orders-list';
import { createAbility } from '@/features/shell/navigation';

export default async function JobOrdersPage() {
  const session = await requireSession('office');
  const ability = createAbility(session.rules);
  if (!ability.can('read', 'JobOrder')) return <ForbiddenState />;
  return (
    <JobOrdersList
      canCreate={ability.can('create', 'JobOrder')}
      canUpdate={ability.can('update', 'JobOrder')}
      canApprove={ability.can('approve', 'JobOrder')}
    />
  );
}
