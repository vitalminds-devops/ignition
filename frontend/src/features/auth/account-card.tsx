import type { ReactNode } from 'react';
import { PlateChip } from '@/components/plate-chip';

/** One centered column on white, no card: sign in and change password. */
export function AccountCard({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <main
      id="main-content"
      className="grid min-h-svh place-items-center bg-background px-4 py-12"
    >
      <div className="grid w-full max-w-90 gap-7">
        <PlateChip aria-label="VMS">VMS</PlateChip>
        <header className="grid gap-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-balance">
            {title}
          </h1>
          {intro && <p className="text-muted-foreground">{intro}</p>}
        </header>
        {children}
      </div>
    </main>
  );
}
