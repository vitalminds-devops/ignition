import { format } from 'date-fns';
import { tz } from '@date-fns/tz';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { AppLogoMark } from '@/components/app-logo';
import { MANILA_TIME_ZONE } from '@/lib/formatters';
import { getEnvironmentLabel } from './environment';

/** A white card on the canvas with a facts line below: sign in and change password. */
export async function AccountCard({
  title,
  intro,
  note,
  children,
}: {
  title: string;
  intro?: string;
  note?: string;
  children: ReactNode;
}) {
  const environment = getEnvironmentLabel((await headers()).get('host'));
  const today = format(new Date(), 'EEEE, d MMM yyyy', {
    in: tz(MANILA_TIME_ZONE),
  });
  const facts = [today, environment, note].filter(
    (fact) => fact !== null && fact !== undefined,
  );
  return (
    <div className="grid min-h-svh grid-rows-[1fr_auto] bg-muted">
      <main
        id="main-content"
        className="grid place-items-center px-4 pt-12 pb-8"
      >
        <div className="grid w-full max-w-100 gap-7 rounded-xl bg-card p-6 shadow-surface sm:p-8">
          <p className="flex items-center gap-2.5 text-base font-semibold">
            <AppLogoMark className="size-9 [&_svg]:size-5" /> Ignition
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
      <footer className="px-4 pb-6 text-center text-[13px] text-subtle-foreground">
        <ul className="flex flex-col items-center gap-1.5 sm:flex-row sm:justify-center sm:gap-0">
          {facts.map((fact) => (
            <li
              key={fact}
              className="sm:[&:not(:first-child)]:before:mx-2.5 sm:[&:not(:first-child)]:before:content-['·']"
            >
              {fact === environment ? (
                <span className="rounded-full border border-input px-2.5 py-0.5 font-medium text-muted-foreground">
                  {fact}
                </span>
              ) : (
                fact
              )}
            </li>
          ))}
        </ul>
      </footer>
    </div>
  );
}
