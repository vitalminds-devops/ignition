import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import type { ReactNode } from 'react';
import { QueryProvider } from '@/components/query-provider';
import { Toaster } from '@/components/ui/sonner';
import { cn } from '@/lib/utils';
import './globals.css';

const geist = Geist({ subsets: ['latin'], variable: '--font-geist-sans' });
const geistMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-geist-mono',
});

export const metadata: Metadata = {
  title: 'Ignition',
  description: 'Ignition Vehicle Management System',
  icons: { apple: '/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'Ignition' },
};

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}): ReactNode {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(geist.variable, geistMono.variable)}
    >
      <body className="min-h-screen bg-sidebar font-sans text-sm text-foreground antialiased">
        <QueryProvider>{children}</QueryProvider>
        {/* Phone toasts sit above the driver tab bar. */}
        <Toaster
          position="bottom-right"
          closeButton
          mobileOffset={{ bottom: 88 }}
        />
      </body>
    </html>
  );
}
