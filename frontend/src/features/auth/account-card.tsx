import type { ReactNode } from 'react';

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
      className="grid min-h-screen place-items-center px-5 py-12"
    >
      <div className="w-full max-w-sm">
        <p className="mb-4 text-xl font-semibold tracking-tight">VMS</p>
        <section className="rounded-lg border bg-card p-6 sm:p-8">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {intro && <p className="mt-1 text-muted-foreground">{intro}</p>}
          <div className="mt-6">{children}</div>
        </section>
      </div>
    </main>
  );
}
