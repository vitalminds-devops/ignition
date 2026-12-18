'use client';

import { Share, X } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import type { JSX } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import type { TutorialStep } from '@/features/tutorials/tutorial-model';
import { Tutorial } from '@/features/tutorials/tutorial-provider';

const DISMISSED_KEY = 'ignition:ios-install-dismissed';

const INSTALL_STEPS: TutorialStep[] = [
  {
    target: 'install-steps',
    title: 'Add Ignition to your Home Screen',
    body: 'Tap Share in Safari’s toolbar, then Add to Home Screen. Ignition then opens from its own icon, like an app.',
  },
  {
    target: 'install-dismiss',
    title: 'Hide these steps if you don’t need them',
    body: 'Tap X and the card won’t show again on this phone.',
  },
];

interface InstallEnvironment {
  userAgent: string;
  maxTouchPoints: number;
  isStandalone: boolean;
}

/** True on iOS Safari when Ignition isn't on the home screen yet (AC-41.2). */
export function shouldShowIosInstallSteps({
  userAgent,
  maxTouchPoints,
  isStandalone,
}: InstallEnvironment): boolean {
  if (isStandalone) return false;
  // iPadOS reports a Mac user agent; touch support tells them apart.
  const isIos =
    /iPhone|iPad|iPod/.test(userAgent) ||
    (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  // Other iOS browsers (CriOS, FxiOS, EdgiOS) can't add to the home screen on iOS 16.
  const isSafari =
    /Safari/.test(userAgent) && !/CriOS|FxiOS|EdgiOS/.test(userAgent);
  return isIos && isSafari;
}

function readEnvironment(): boolean {
  const isStandalone =
    // Optional: older WebViews and test DOMs have no matchMedia.
    window.matchMedia?.('(display-mode: standalone)').matches ||
    ('standalone' in navigator && navigator.standalone === true);
  return shouldShowIosInstallSteps({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
    isStandalone,
  });
}

function readDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

const noSubscription = () => () => undefined;

/** Add to Home Screen steps for drivers on iOS Safari; dismissible. */
export function IosInstallSteps(): JSX.Element | null {
  const isEligible = useSyncExternalStore(
    noSubscription,
    () => readEnvironment() && !readDismissed(),
    () => false,
  );
  const [isDismissed, setIsDismissed] = useState(false);
  if (!isEligible || isDismissed) return null;

  function dismiss() {
    setIsDismissed(true);
    try {
      localStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // Private mode: the card simply comes back next time.
    }
  }

  return (
    <Alert className="relative pr-12" data-tour="install-steps">
      {/* A page-kind tip: it starts with the card and sits beside the page's in Take a tour. */}
      <Tutorial
        id="action:app.install"
        label="Install Ignition"
        kind="page"
        steps={INSTALL_STEPS}
      />
      <Share aria-hidden />
      <AlertTitle>Install Ignition</AlertTitle>
      <AlertDescription>Tap Share, then Add to Home Screen.</AlertDescription>
      <Button
        variant="ghost"
        size="icon"
        className="absolute top-1.5 right-1.5"
        aria-label="Dismiss install steps"
        data-tour="install-dismiss"
        onClick={dismiss}
      >
        <X aria-hidden />
      </Button>
    </Alert>
  );
}
