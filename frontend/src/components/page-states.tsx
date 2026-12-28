import { CircleAlert, Inbox } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from '@/components/ui/card';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
} from '@/components/ui/empty';
import { Button } from '@/components/ui/button';

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <Empty className="min-h-52 border bg-card">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Inbox aria-hidden />
        </EmptyMedia>
        <h2 className="text-base font-semibold">{title}</h2>
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}

/** Keeps a page's main heading while it shows a loading, empty, or blocked state. */
export function TitledState({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      {children}
    </div>
  );
}

export function ErrorState({
  retry,
  requestId,
  isWholePage = false,
}: {
  retry?: () => void;
  requestId?: string;
  /** Set when the page shows no other main heading. */
  isWholePage?: boolean;
}) {
  const Heading = isWholePage ? 'h1' : 'h2';
  return (
    <section className="mx-auto max-w-lg space-y-3 p-6">
      <Alert variant="destructive">
        <CircleAlert aria-hidden />
        <AlertTitle>
          <Heading>Something went wrong</Heading>
        </AlertTitle>
        {requestId && (
          <AlertDescription>Request ID {requestId}</AlertDescription>
        )}
      </Alert>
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
    <Card className="mx-auto w-full max-w-lg shadow-none">
      <CardHeader>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <CardDescription>{children}</CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild>
          <Link href="/">Go to home</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
