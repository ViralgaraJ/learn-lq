import type { Metadata } from 'next';

import { AuthShell } from '@/components/auth/AuthShell';
import { ResetPasswordForm } from '@/components/auth/ResetPasswordForm';

export const metadata: Metadata = { title: 'Reset password' };

export default function ResetPasswordPage({
  searchParams,
}: {
  searchParams: { token?: string };
}) {
  return (
    <AuthShell title="Reset password" subtitle="Choose a new password for your account.">
      <ResetPasswordForm token={searchParams.token ?? null} />
    </AuthShell>
  );
}
