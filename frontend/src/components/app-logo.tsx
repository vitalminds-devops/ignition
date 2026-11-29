import { Truck } from 'lucide-react';
import { cn } from '@/lib/utils';

/** The VMS logo mark: a truck on a black rounded tile (DESIGN.md, Logo). */
export function AppLogoMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground [&_svg]:size-4',
        className,
      )}
    >
      <Truck />
    </span>
  );
}
