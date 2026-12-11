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
  return (
    <>
      <AccountThemeScript userId={session.user.id} />
      <AccountTheme userId={session.user.id} />
      <AuthenticatedShell session={session}>{children}</AuthenticatedShell>
    </>
  );
}
