import { Truck } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from '@/components/ui/card';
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
      className="grid min-h-svh place-items-center bg-sidebar px-5 py-10"
    >
      <div className="w-full max-w-md">
        <div className="mb-4 flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-md bg-primary text-primary-foreground">
            <Truck className="size-5" aria-hidden />
          </span>
          <p className="text-base font-semibold">VMS</p>
        </div>
        <Card className="gap-5 shadow-none sm:py-8">
          <CardHeader className="sm:px-8">
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            {intro && <CardDescription>{intro}</CardDescription>}
          </CardHeader>
          <CardContent className="sm:px-8">{children}</CardContent>
        </Card>
      </div>
    </main>
  );
}
