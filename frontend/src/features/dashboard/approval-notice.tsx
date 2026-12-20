import Link from 'next/link';
import { ArrowRight, ClipboardCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export function ApprovalNotice({ count }: { count: number }) {
  const summary =
    count === 0
      ? 'No job orders waiting'
      : `${count} job order${count === 1 ? '' : 's'}`;

  return (
    <Card className="gap-3 border-primary/20 bg-primary/[0.03] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <ClipboardCheck aria-hidden className="size-5" />
        </div>
        <div>
          <h2 className="text-base font-semibold tracking-tight">
            Awaiting my approval
          </h2>
          <p className="text-sm text-muted-foreground">{summary}</p>
        </div>
      </div>
      <Button asChild className="w-full sm:w-auto">
        <Link href="/job-orders?awaitingMyApproval=true">
          View approval queue
          <ArrowRight aria-hidden />
        </Link>
      </Button>
    </Card>
  );
}
