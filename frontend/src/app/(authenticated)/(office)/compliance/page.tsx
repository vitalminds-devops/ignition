import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { ComplianceBoard } from '@/features/compliance/compliance-board';
import { createAbility } from '@/features/shell/navigation';

export default async function CompliancePage() {
  const session = await requireSession('office');
  const ability = createAbility(session.rules);
  if (!ability.can('read', 'CompliancePeriod')) return <ForbiddenState />;
  return (
    <ComplianceBoard
      csrfToken={session.csrfToken}
      canCreate={ability.can('create', 'CompliancePeriod')}
    />
  );
}
