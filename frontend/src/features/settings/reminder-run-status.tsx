import { CircleAlert } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { formatManilaDate } from '@/lib/formatters';
import type { SystemSettings } from './api';

const STATUS_LABELS = {
  RUNNING: 'Running',
  SENT: 'Sent',
  NOTHING_TO_SEND: 'Nothing to send',
  FAILED: 'Failed',
} as const;
const timeFormat = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila',
  hour: 'numeric',
  minute: '2-digit',
});

/** The last daily reminder email, and an alert when it failed (AC-13.4). */
export function ReminderRunStatus({
  run,
}: {
  run: SystemSettings['lastReminderRun'];
}) {
  return (
    <div data-tour="settings-run" className="grid gap-4">
      {run?.status === 'FAILED' && (
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertTitle>The reminder email failed</AlertTitle>
          <AlertDescription>
            In-app reminders still work. It retries every 30 minutes until
            18:00.
          </AlertDescription>
        </Alert>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Delivery status</CardTitle>
          <CardDescription>
            The most recent daily reminder email run.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {run ? (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-5">
              <div className="space-y-1">
                <dt className="text-sm text-muted-foreground">Date</dt>
                <dd className="font-medium">{formatManilaDate(run.runDate)}</dd>
              </div>
              <div className="space-y-1">
                <dt className="text-sm text-muted-foreground">Status</dt>
                <dd>
                  <Badge
                    variant={
                      run.status === 'FAILED' ? 'destructive' : 'secondary'
                    }
                  >
                    {STATUS_LABELS[run.status]}
                  </Badge>
                </dd>
              </div>
              <div className="space-y-1">
                <dt className="text-sm text-muted-foreground">Attempts</dt>
                <dd className="font-mono font-medium tabular-nums">
                  {run.attempts}
                </dd>
              </div>
              <div className="space-y-1">
                <dt className="text-sm text-muted-foreground">Finished</dt>
                <dd className="font-medium">
                  {run.finishedAt
                    ? timeFormat.format(new Date(run.finishedAt))
                    : '—'}
                </dd>
              </div>
            </dl>
          ) : (
            <div className="rounded-lg border border-dashed px-4 py-8 text-center">
              <p className="font-medium">No reminder run yet</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Delivery details will appear here after the first scheduled run.
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
