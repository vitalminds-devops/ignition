import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { EditJobOrder } from '@/features/job-orders/job-order-detail';
import { createAbility } from '@/features/shell/navigation';

export default async function EditJobOrderPage({
  params,
}: {
  params: Promise<{ jobOrderId: string }>;
}) {
  const session = await requireSession('office');
  const ability = createAbility(session.rules);
  if (!ability.can('update', 'JobOrder')) return <ForbiddenState />;
  const { jobOrderId } = await params;
  return <EditJobOrder id={jobOrderId} csrfToken={session.csrfToken} />;
}
