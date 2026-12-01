import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { ChecklistsList } from '@/features/checklists/checklists-list';
import { createAbility } from '@/features/shell/navigation';

export default async function ChecklistsPage() {
  const session = await requireSession('office');
  if (!createAbility(session.rules).can('read', 'Checklist'))
    return <ForbiddenState />;
  return <ChecklistsList />;
}
