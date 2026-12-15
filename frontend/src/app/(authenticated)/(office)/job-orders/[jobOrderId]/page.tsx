import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { JobOrderDetail } from '@/features/job-orders/job-order-detail';
import { createAbility } from '@/features/shell/navigation';

export default async function JobOrderPage({
  params,
}: {
  params: Promise<{ jobOrderId: string }>;
}) {
  const session = await requireSession('office');
  const ability = createAbility(session.rules);
  if (!ability.can('read', 'JobOrder')) return <ForbiddenState />;
  const { jobOrderId } = await params;
  return <JobOrderDetail id={jobOrderId} csrfToken={session.csrfToken} />;
}
