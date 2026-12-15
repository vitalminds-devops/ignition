import type { ReactNode } from 'react';
import { AuthLayout } from '@/features/auth/auth-layout';

export default function LoginLayout({ children }: { children: ReactNode }) {
  return (
    <AuthLayout
      systemAppearance
      title="Sign in to Ignition"
      intro="Use the username your administrator gave you."
      footer="Forgot your password? Your administrator can reset it."
    >
      {children}
    </AuthLayout>
  );
}
