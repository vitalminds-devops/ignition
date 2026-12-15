import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { ChecklistDetail } from '@/features/checklists/checklist-detail';
import { createAbility } from '@/features/shell/navigation';

export default async function ChecklistPage({
  params,
}: {
  params: Promise<{ checklistId: string }>;
}) {
  const [session, { checklistId }] = await Promise.all([
    requireSession('office'),
    params,
  ]);
  const ability = createAbility(session.rules);
  if (!ability.can('read', 'Checklist')) return <ForbiddenState />;
  return (
    <ChecklistDetail
      id={checklistId}
      csrfToken={session.csrfToken}
      canCreateJobOrder={ability.can('create', 'JobOrder')}
    />
  );
}
