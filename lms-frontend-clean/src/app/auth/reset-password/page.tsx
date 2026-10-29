import type { Metadata } from 'next';

import { AuthShell } from '@/components/auth/AuthShell';
import { ResetPasswordForm } from '@/components/auth/ResetPasswordForm';

export const metadata: Metadata = { title: 'Reset password' };

export default async function ResetPasswordPage(props: {
  searchParams: Promise<{ token?: string }>;
}) {
  const searchParams = await props.searchParams;
  return (
    <AuthShell title="Reset password" subtitle="Choose a new password for your account.">
      <ResetPasswordForm token={searchParams.token ?? null} />
    </AuthShell>
  );
}
