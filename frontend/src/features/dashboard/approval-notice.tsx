import Link from 'next/link';
import { ArrowRight, ClipboardCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export function ApprovalNotice({ count }: { count: number }) {
  const summary =
    count === 0
      ? 'No job orders are waiting for your review right now.'
      : `${count} job order${count === 1 ? '' : 's'} ${count === 1 ? 'is' : 'are'} waiting for your review.`;

  return (
    <Card className="border-primary/20 bg-primary/[0.03]">
      <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <ClipboardCheck aria-hidden className="size-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <h2 className="text-base font-semibold tracking-tight">
              Awaiting my approval · {count}
            </h2>
            <p className="text-sm text-muted-foreground">{summary}</p>
          </div>
        </div>
        <Button asChild className="w-full shrink-0 sm:w-auto">
          <Link href="/job-orders?awaitingMyApproval=true">
            Review job orders waiting for your approval
            <ArrowRight aria-hidden />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
