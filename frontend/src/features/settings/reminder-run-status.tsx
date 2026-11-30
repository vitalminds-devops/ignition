import { CircleAlert } from 'lucide-react';
import { DetailCard, DetailRow, DetailSection } from '@/components/detail-list';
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
    <div className="grid max-w-2xl gap-4">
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
      <DetailCard>
        <DetailSection title="Last reminder email">
          {run ? (
            <>
              <DetailRow label="Date">
                {formatManilaDate(run.runDate)}
              </DetailRow>
              <DetailRow label="Status">{STATUS_LABELS[run.status]}</DetailRow>
              <DetailRow label="Attempts">{run.attempts}</DetailRow>
              <DetailRow label="Finished">
                {run.finishedAt && timeFormat.format(new Date(run.finishedAt))}
              </DetailRow>
            </>
          ) : (
            <p className="text-muted-foreground">
              No reminder email has run yet.
            </p>
          )}
        </DetailSection>
      </DetailCard>
    </div>
  );
}
