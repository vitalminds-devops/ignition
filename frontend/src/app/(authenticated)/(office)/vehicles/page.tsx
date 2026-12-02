import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { createAbility } from '@/features/shell/navigation';
import { VehiclesList } from '@/features/vehicles/vehicles-list';

export default async function VehiclesPage() {
  const session = await requireSession('office');
  const ability = createAbility(session.rules);
  if (!ability.can('read', 'Vehicle')) return <ForbiddenState />;
  return (
    <VehiclesList
      canCreate={ability.can('create', 'Vehicle')}
      canUpdate={ability.can('update', 'Vehicle')}
      canAssign={ability.can('create', 'Assignment')}
      canRecordFuel={ability.can('create', 'FuelEntry')}
      canCreateJobOrder={ability.can('create', 'JobOrder')}
      csrfToken={session.csrfToken}
    />
  );
}
