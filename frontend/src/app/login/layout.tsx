import { headers } from 'next/headers';
import { Suspense, type ReactNode } from 'react';
import { getEnvironmentLabel } from '@/features/auth/environment';
import { cn } from '@/lib/utils';
import { LoginAppearance, LoginAppearanceScript } from './login-appearance';
import {
  LoginBrandPanel,
  LoginCompactArtwork,
  LoginCompactBrand,
} from './login-brand';
import styles from './login.module.css';

export default function LoginLayout({ children }: { children: ReactNode }) {
  return (
    <div
      data-login-appearance
      suppressHydrationWarning
      className={cn(
        'grid min-h-dvh bg-background text-foreground lg:grid-cols-2',
        styles.page,
      )}
    >
      <LoginAppearanceScript />
      <LoginBrandPanel />
      <main
        id="main-content"
        className="relative isolate flex min-w-0 flex-col px-6 max-lg:bg-(--compact-background) lg:px-10"
      >
        <LoginCompactArtwork />
        <div className="flex justify-end pt-6 md:pt-8 lg:absolute lg:top-0 lg:right-8">
          <div className="relative">
            <LoginAppearance />
            <Suspense>
              <LoginEnvironment />
            </Suspense>
          </div>
        </div>
        <div className="mx-auto w-full max-w-[26.25rem] pt-8 pb-[clamp(5rem,15svh,10rem)] md:max-w-[min(60vw,32rem)] md:pt-[clamp(4rem,10svh,7rem)] lg:my-auto lg:max-w-[26.25rem] lg:py-24">
          <LoginCompactBrand />
          <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight max-lg:text-center md:text-4xl lg:text-[2rem]">
            Sign in to Ignition
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground max-lg:text-center md:max-lg:text-base">
            Use the username your administrator gave you.
          </p>
          <div className="mt-8">{children}</div>
          <p className="mt-6 text-center text-[13px] leading-relaxed text-muted-foreground">
            Forgot your password? Your administrator can reset it.
          </p>
        </div>
      </main>
    </div>
  );
}

async function LoginEnvironment() {
  const environment = getEnvironmentLabel((await headers()).get('host'));
  return environment ? (
    <p className="absolute top-full right-1 mt-1.5 text-xs text-muted-foreground">
      {environment} environment
    </p>
  ) : null;
}
