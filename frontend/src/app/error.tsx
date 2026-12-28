'use client';

import { ErrorState } from '@/components/page-states';

export default function PageError({ reset }: { reset: () => void }) {
  return (
    <main id="main-content" className="p-6">
      <ErrorState isWholePage retry={reset} />
    </main>
  );
}
