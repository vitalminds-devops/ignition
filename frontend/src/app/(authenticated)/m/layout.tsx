import type { ReactNode } from 'react';
import { requireSession } from '@/features/auth/server-session';
import { ServiceWorkerRegistrar } from '@/features/pwa/service-worker-registrar';

export default async function DriverLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireSession('driver');
  return (
    <>
      <ServiceWorkerRegistrar />
      {children}
    </>
  );
}
