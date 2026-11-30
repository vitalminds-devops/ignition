import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { FuelList } from '@/features/fuel/fuel-list';
import { createAbility } from '@/features/shell/navigation';

export default async function FuelPage() {
  const session = await requireSession('office');
  const ability = createAbility(session.rules);
  if (!ability.can('read', 'FuelEntry')) return <ForbiddenState />;
  return (
    <FuelList
      canCreate={ability.can('create', 'FuelEntry')}
      canUpdate={ability.can('update', 'FuelEntry')}
      csrfToken={session.csrfToken}
    />
  );
}
