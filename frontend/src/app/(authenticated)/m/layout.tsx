import type { ReactNode } from 'react';
import { requireSession } from '@/features/auth/server-session';

export default async function DriverLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireSession('driver');
  return children;
}
