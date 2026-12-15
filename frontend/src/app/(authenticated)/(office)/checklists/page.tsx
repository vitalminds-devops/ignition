import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { ChecklistsList } from '@/features/checklists/checklists-list';
import { createAbility } from '@/features/shell/navigation';

export default async function ChecklistsPage() {
  const session = await requireSession('office');
  const ability = createAbility(session.rules);
  if (!ability.can('read', 'Checklist')) return <ForbiddenState />;
  return (
    <ChecklistsList
      csrfToken={session.csrfToken}
      canCreateJobOrder={ability.can('create', 'JobOrder')}
    />
  );
}
