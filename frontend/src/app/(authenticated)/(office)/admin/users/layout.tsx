import type { ReactNode } from 'react';
import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { canManageUsers } from '@/features/users/server-data';

export default async function UsersLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session = await requireSession('office');
  if (!canManageUsers(session)) return <ForbiddenState />;
  return children;
}
