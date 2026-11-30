import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { createAbility } from '@/features/shell/navigation';
import { directories } from './directory';
import type { Directory } from './directory';
import { DirectoryList } from './directory-list';

export async function DirectoryPage({ directory }: { directory: Directory }) {
  const session = await requireSession('office');
  const ability = createAbility(session.rules);
  const { subject } = directories[directory];
  if (!ability.can('read', subject)) return <ForbiddenState />;
  return (
    <DirectoryList
      directory={directory}
      canManage={ability.can('manage', subject)}
      csrfToken={session.csrfToken}
    />
  );
}
