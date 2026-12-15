import { Bell } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

/** The header bell: the expiring and expired count, linking to /expiring (AC-13.1). */
export function ReminderBell({ count }: { count: number }) {
  return (
    <Button asChild variant="ghost" className="h-11">
      <Link
        href="/expiring"
        aria-label={`Reminders, ${String(count)} ${count === 1 ? 'expiring item' : 'expiring items'}`}
      >
        <Bell aria-hidden />
        <Badge variant="secondary" aria-hidden>
          {count}
        </Badge>
      </Link>
    </Button>
  );
}
