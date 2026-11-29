import type { ReactNode } from 'react';
import { AppLogoMark } from '@/components/app-logo';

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
        <p className="flex items-center gap-2.5 text-base font-semibold">
          <AppLogoMark className="size-9 [&_svg]:size-5" /> VMS
        </p>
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
