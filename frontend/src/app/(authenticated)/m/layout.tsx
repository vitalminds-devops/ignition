import type { ReactNode } from 'react';
import { requireSession } from '@/features/auth/server-session';
import { DriverUserProvider } from '@/features/outbox/driver-user';
import { OutboxSender } from '@/features/outbox/outbox-sender';
import { ServiceWorkerRegistrar } from '@/features/pwa/service-worker-registrar';

export default async function DriverLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session = await requireSession('driver');
  return (
    <DriverUserProvider userId={session.user.id}>
      <ServiceWorkerRegistrar />
      <OutboxSender />
      {children}
    </DriverUserProvider>
  );
}
