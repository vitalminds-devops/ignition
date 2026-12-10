'use client';

import { useEffect } from 'react';
import { registerServiceWorker } from './service-worker';

const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? 'dev';

/** Registers the service worker on driver pages, in production builds only (dev caching breaks reloads). */
export function ServiceWorkerRegistrar(): null {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    registerServiceWorker(BUILD_ID).catch((error: unknown) => {
      // The app works online without it; offline support is a bonus here.
      console.warn('Service worker registration failed', error);
    });
  }, []);
  return null;
}
