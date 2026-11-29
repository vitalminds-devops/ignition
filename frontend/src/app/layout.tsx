import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import type { ReactNode } from 'react';
import { Toaster } from 'sonner';
import { QueryProvider } from '@/components/query-provider';
import { cn } from '@/lib/utils';
import './globals.css';

const geist = Geist({ subsets: ['latin'], variable: '--font-geist-sans' });
const geistMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-geist-mono',
});

export const metadata: Metadata = {
  title: 'VMS',
  description: 'Vehicle Management System',
};

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}): ReactNode {
  return (
    <html lang="en" className={cn(geist.variable, geistMono.variable)}>
      <body className="min-h-screen bg-sidebar font-sans text-sm text-foreground antialiased">
        <QueryProvider>{children}</QueryProvider>
        <Toaster
          theme="light"
          position="top-right"
          closeButton
          className="[--border-radius:var(--radius)]"
          toastOptions={{ classNames: { toast: 'shadow-overlay!' } }}
        />
      </body>
    </html>
  );
}
