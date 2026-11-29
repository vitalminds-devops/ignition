import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { LookupsPage } from '@/features/lookups/lookups-page';
import { createAbility } from '@/features/shell/navigation';

export default async function AdminLookupsPage() {
  const session = await requireSession('office');
  if (!createAbility(session.rules).can('manage', 'Lookup'))
    return <ForbiddenState />;
  return <LookupsPage csrfToken={session.csrfToken} />;
}
