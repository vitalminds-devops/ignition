import type { Metadata } from 'next';
import { Geist } from 'next/font/google';
import type { ReactNode } from 'react';
import { Toaster } from 'sonner';
import { QueryProvider } from '@/components/query-provider';
import './globals.css';

const geist = Geist({ subsets: ['latin'], variable: '--font-geist-sans' });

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
    <html lang="en" className={geist.variable}>
      <body className="min-h-screen bg-sidebar font-sans text-sm text-foreground antialiased">
        <QueryProvider>{children}</QueryProvider>
        <Toaster theme="light" position="top-right" closeButton />
      </body>
    </html>
  );
}
