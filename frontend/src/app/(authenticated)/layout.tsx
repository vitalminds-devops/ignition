import type { ReactNode } from 'react';
import { requireSession } from '@/features/auth/server-session';
import { AuthenticatedShell } from '@/features/shell/shell';

export default async function ProtectedLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session = await requireSession();
  return <AuthenticatedShell session={session}>{children}</AuthenticatedShell>;
}
