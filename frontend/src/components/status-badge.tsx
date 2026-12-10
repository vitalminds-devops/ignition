import {
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleMinus,
  CirclePause,
  Clock,
  Loader,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

/** The five status tones (DESIGN.md, Status tones). */
export type StatusTone = 'danger' | 'warning' | 'progress' | 'done' | 'neutral';

/** Icons a status may use instead of its tone's default. */
export const STATUS_ICONS = {
  alert: CircleAlert,
  clock: Clock,
  pause: CirclePause,
  progress: Loader,
  waiting: CircleDot,
  done: CircleCheck,
  draft: CircleDashed,
  off: CircleMinus,
} as const satisfies Record<string, LucideIcon>;

type StatusIcon = keyof typeof STATUS_ICONS;

const TONE_ICON: Record<StatusTone, StatusIcon> = {
  danger: 'alert',
  warning: 'clock',
  progress: 'progress',
  done: 'done',
  neutral: 'draft',
};

// Filled icons get a white glyph on a colored disc; line icons take the color.
const FILLED: ReadonlySet<StatusIcon> = new Set([
  'alert',
  'clock',
  'pause',
  'done',
  'off',
]);

const TONE_COLOR: Record<StatusTone, { fill: string; line: string }> = {
  danger: { fill: 'fill-status-red', line: 'text-status-red' },
  warning: { fill: 'fill-status-amber', line: 'text-status-amber' },
  progress: { fill: 'fill-status-blue', line: 'text-status-blue' },
  done: { fill: 'fill-status-green', line: 'text-status-green' },
  neutral: { fill: 'fill-status-gray', line: 'text-status-gray' },
};

/**
 * A status as an outline pill: dark text, and the tone's color only in the
 * icon. Danger reads bold; on driver pages (`size="lg"`) it turns solid red.
 */
export function StatusBadge({
  tone,
  icon = TONE_ICON[tone],
  size = 'default',
  className,
  children,
}: {
  tone: StatusTone;
  icon?: StatusIcon;
  size?: 'default' | 'lg';
  className?: string;
  children: ReactNode;
}) {
  const Icon = STATUS_ICONS[icon];
  const isSolid = tone === 'danger' && size === 'lg';
  const color = TONE_COLOR[tone];
  const iconClass = FILLED.has(icon)
    ? cn(
        color.fill,
        'text-background',
        isSolid && 'fill-background text-danger',
      )
    : color.line;
  return (
    <Badge
      variant="status"
      size={size}
      data-tone={tone}
      className={cn(
        tone === 'danger' && 'font-semibold',
        isSolid && 'border-danger bg-danger text-danger-foreground',
        className,
      )}
    >
      <Icon aria-hidden className={iconClass} />
      {children}
    </Badge>
  );
}
