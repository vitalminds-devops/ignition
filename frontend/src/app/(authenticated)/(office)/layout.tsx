import type { ReactNode } from 'react';
import { requireSession } from '@/features/auth/server-session';

export default async function OfficeLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireSession('office');
  return children;
}
