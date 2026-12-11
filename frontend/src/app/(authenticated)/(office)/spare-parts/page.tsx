import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { createAbility } from '@/features/shell/navigation';
import { PartsList } from '@/features/spare-parts/parts-list';

export default async function Page() {
  const session = await requireSession('office');
  const ability = createAbility(session.rules);
  if (!ability.can('read', 'SparePart')) return <ForbiddenState />;
  return (
    <PartsList
      csrfToken={session.csrfToken}
      canCreate={ability.can('create', 'SparePart')}
      canEdit={ability.can('update', 'SparePart')}
      canRecord={ability.can('create', 'StockMovement')}
    />
  );
}
