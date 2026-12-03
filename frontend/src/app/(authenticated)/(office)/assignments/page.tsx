import { ForbiddenState } from '@/components/page-states';
import { AssignmentsList } from '@/features/assignments/assignments-list';
import { requireSession } from '@/features/auth/server-session';
import { createAbility } from '@/features/shell/navigation';

export default async function AssignmentsPage() {
  const session = await requireSession('office');
  const ability = createAbility(session.rules);
  if (!ability.can('read', 'Assignment')) return <ForbiddenState />;
  return (
    <AssignmentsList
      canChange={ability.can('create', 'Assignment')}
      canDeactivateDriver={ability.can('update', 'Driver')}
      csrfToken={session.csrfToken}
    />
  );
}
