import Image from 'next/image';
import ignitionMark from '@/assets/ignite-mark.png';
import { cn } from '@/lib/utils';

/** The Ignition brand mark. */
export function AppLogoMark({ className }: { className?: string }) {
  return (
    <Image
      src={ignitionMark}
      alt=""
      aria-hidden
      width={32}
      height={32}
      className={cn('size-8 shrink-0 object-contain', className)}
    />
  );
}
