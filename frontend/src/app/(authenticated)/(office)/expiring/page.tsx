import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { ExpiringPage } from '@/features/reminders/expiring-page';
import { createAbility } from '@/features/shell/navigation';

export default async function ExpiringRoute() {
  const session = await requireSession('office');
  if (!createAbility(session.rules).can('read', 'Reminder'))
    return <ForbiddenState />;
  return <ExpiringPage />;
}
