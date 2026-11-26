import Link from 'next/link';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';

export default function Home(): ReactNode {
  return (
    <main className="flex min-h-screen items-center px-6 py-16 sm:px-12">
      <div className="mx-auto w-full max-w-md border border-border bg-card p-7 sm:p-10">
        <h1 className="text-4xl font-semibold tracking-tight text-card-foreground">
          VMS
        </h1>
        <p className="mt-2 text-base text-muted-foreground">
          Vehicle Management System
        </p>
        <Button asChild className="mt-7">
          <Link href="/healthz" prefetch={false}>
            Web health check
          </Link>
        </Button>
      </div>
    </main>
  );
}
