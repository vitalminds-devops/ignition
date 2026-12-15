import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { DriverDetails } from '@/features/drivers/driver-details';
import { createAbility } from '@/features/shell/navigation';

export default async function DriverRoute({
  params,
}: {
  params: Promise<{ driverId: string }>;
}) {
  const { driverId } = await params;
  const session = await requireSession('office');
  const ability = createAbility(session.rules);
  if (!ability.can('read', 'Driver')) return <ForbiddenState />;
  return (
    <DriverDetails
      driverId={driverId}
      actorId={session.user.id}
      csrfToken={session.csrfToken}
      permissions={{
        canUpdate: ability.can('update', 'Driver'),
        canAnonymize: ability.can('manage', 'Driver'),
        canReadHistory: ability.can('read', 'History'),
        canReadAssignments: ability.can('read', 'Assignment'),
        canAssign: ability.can('create', 'Assignment'),
        canManageUsers: ability.can('manage', 'User'),
      }}
    />
  );
}
