import Link from 'next/link';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';

export function EmptyState({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <section className="rounded-lg border bg-card p-8 text-center">
      <h2 className="font-semibold">{title}</h2>
      {description && (
        <p className="mt-1 text-muted-foreground">{description}</p>
      )}
    </section>
  );
}

export function ErrorState({
  retry,
  requestId,
}: {
  retry?: () => void;
  requestId?: string;
}) {
  return (
    <section className="space-y-3 rounded-lg border bg-card p-6">
      <h1 role="alert" className="text-xl font-semibold">
        Something went wrong
      </h1>
      {requestId && <p>Request ID {requestId}</p>}
      {retry && (
        <Button type="button" onClick={retry}>
          Try again
        </Button>
      )}
    </section>
  );
}

export function ForbiddenState() {
  return (
    <StatusPage title="Access denied">
      You don’t have access to this page.
    </StatusPage>
  );
}

export function StatusPage({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="mx-auto max-w-lg space-y-3 rounded-lg border bg-card p-8">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="text-muted-foreground">{children}</p>
      <Button asChild>
        <Link href="/">Go to home</Link>
      </Button>
    </section>
  );
}
