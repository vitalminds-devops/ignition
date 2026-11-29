import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { createAbility } from '@/features/shell/navigation';
import { NewVehiclePage } from '@/features/vehicles/vehicle-pages';

export default async function NewVehicleRoute() {
  const session = await requireSession('office');
  if (!createAbility(session.rules).can('create', 'Vehicle'))
    return <ForbiddenState />;
  return <NewVehiclePage csrfToken={session.csrfToken} />;
}
