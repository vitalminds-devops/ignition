import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { FuelDetails } from '@/features/fuel/fuel-details';
import { createAbility } from '@/features/shell/navigation';

export default async function FuelEntryRoute({
  params,
}: {
  params: Promise<{ fuelEntryId: string }>;
}) {
  const { fuelEntryId } = await params;
  const session = await requireSession('office');
  const ability = createAbility(session.rules);
  if (!ability.can('read', 'FuelEntry')) return <ForbiddenState />;
  return (
    <FuelDetails
      fuelEntryId={fuelEntryId}
      csrfToken={session.csrfToken}
      canUpdate={ability.can('update', 'FuelEntry')}
    />
  );
}
