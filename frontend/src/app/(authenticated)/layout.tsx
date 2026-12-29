import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import {
  AccountTheme,
  AccountThemeScript,
} from '@/features/auth/account-theme';
import { requireSession } from '@/features/auth/server-session';
import { AuthenticatedShell } from '@/features/shell/shell';

export default async function ProtectedLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session = await requireSession();
  // The sidebar writes this cookie each time it opens or collapses.
  const sidebarState = (await cookies()).get('sidebar_state')?.value;
  return (
    <>
      <AccountThemeScript userId={session.user.id} />
      <AccountTheme userId={session.user.id} />
      <AuthenticatedShell
        session={session}
        defaultSidebarOpen={sidebarState !== 'false'}
      >
        {children}
      </AuthenticatedShell>
    </>
  );
}
