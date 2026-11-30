import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { createAbility } from '@/features/shell/navigation';
import { PartDetail } from '@/features/spare-parts/part-detail';

export default async function Page({
  params,
}: {
  params: Promise<{ partId: string }>;
}) {
  const session = await requireSession('office');
  const ability = createAbility(session.rules);
  if (!ability.can('read', 'SparePart')) return <ForbiddenState />;
  const { partId } = await params;
  return (
    <PartDetail
      id={partId}
      csrfToken={session.csrfToken}
      canEdit={ability.can('update', 'SparePart')}
      canRecord={ability.can('create', 'StockMovement')}
    />
  );
}
