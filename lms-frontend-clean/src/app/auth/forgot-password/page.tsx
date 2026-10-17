import type { Metadata } from 'next';

import { AuthShell } from '@/components/auth/AuthShell';
import { ForgotPasswordForm } from '@/components/auth/ForgotPasswordForm';
import { SignInSupport } from '@/components/auth/SignInSupport';
import { serverGetOrNull } from '@/lib/server/api';
import type { SupportContact } from '@/lib/services/support';

export const metadata: Metadata = { title: 'Forgot password' };

export default async function ForgotPasswordPage() {
  const support = await serverGetOrNull<SupportContact>('/auth/support-contact');
  return (
    <AuthShell title="Forgot password?" subtitle="Enter your email and we'll send you a reset link.">
      <ForgotPasswordForm />
      <SignInSupport contact={support} />
    </AuthShell>
  );
}
