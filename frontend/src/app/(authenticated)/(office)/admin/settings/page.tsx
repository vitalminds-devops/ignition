import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { createAbility } from '@/features/shell/navigation';
import { SettingsPage } from '@/features/settings/settings-form';

export default async function AdminSettingsPage() {
  const session = await requireSession('office');
  if (!createAbility(session.rules).can('manage', 'Setting'))
    return <ForbiddenState />;
  return <SettingsPage csrfToken={session.csrfToken} />;
}
