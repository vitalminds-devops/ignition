import type { ReactNode } from 'react';
import { requireSession } from '@/features/auth/server-session';
import { OutboxSender } from '@/features/outbox/outbox-sender';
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
      <OutboxSender />
      {children}
    </>
  );
}
