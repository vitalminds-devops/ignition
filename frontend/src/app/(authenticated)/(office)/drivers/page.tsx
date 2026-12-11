import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { DriversList } from '@/features/drivers/drivers-list';
import { createAbility } from '@/features/shell/navigation';

export default async function DriversPage() {
  const session = await requireSession('office');
  const ability = createAbility(session.rules);
  if (!ability.can('read', 'Driver')) return <ForbiddenState />;
  return (
    <DriversList
      canCreate={ability.can('create', 'Driver')}
      canUpdate={ability.can('update', 'Driver')}
      canAssign={ability.can('create', 'Assignment')}
      csrfToken={session.csrfToken}
    />
  );
}
