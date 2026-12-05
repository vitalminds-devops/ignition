import { headers } from 'next/headers';
import { Suspense, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import {
  AuthBrandPanel,
  AuthCompactArtwork,
  AuthCompactBrand,
} from './auth-brand';
import styles from './auth-layout.module.css';
import { getEnvironmentLabel } from './environment';

export function AuthLayout({
  children,
  title,
  intro,
  footer,
  systemAppearance = false,
}: {
  children: ReactNode;
  title: string;
  intro: string;
  footer?: ReactNode;
  systemAppearance?: boolean;
}) {
  return (
    <div
      className={cn(
        'grid min-h-dvh bg-background text-foreground lg:grid-cols-2',
        styles.page,
        systemAppearance && styles.systemAppearance,
      )}
    >
      <AuthBrandPanel />
      <main
        id="main-content"
        className="relative isolate flex min-w-0 flex-col px-6 max-lg:bg-(--compact-background) lg:px-10"
      >
        <AuthCompactArtwork />
        <Suspense>
          <AuthEnvironment />
        </Suspense>
        <div className="mx-auto w-full max-w-[26.25rem] pt-16 pb-[clamp(5rem,15svh,10rem)] md:max-w-[min(60vw,32rem)] md:pt-[clamp(5rem,14svh,10rem)] lg:my-auto lg:max-w-[26.25rem] lg:py-24">
          <AuthCompactBrand />
          <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight text-balance max-lg:text-center md:text-4xl lg:text-[2rem]">
            {title}
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground max-lg:text-center md:max-lg:text-base">
            {intro}
          </p>
          <div className="mt-8">{children}</div>
          {footer && (
            <div className="mt-6 text-center text-[13px] leading-relaxed text-muted-foreground">
              {footer}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

async function AuthEnvironment() {
  const environment = getEnvironmentLabel((await headers()).get('host'));
  return environment ? (
    <p className="absolute top-6 right-6 text-xs text-muted-foreground md:top-8 md:right-8">
      {environment} environment
    </p>
  ) : null;
}
