import type { Metadata } from 'next';

import { AuthShell } from '@/components/auth/AuthShell';
import { ConfirmEmailChangeForm } from '@/components/auth/ConfirmEmailChangeForm';

export const metadata: Metadata = { title: 'Confirm new email' };

export default function ConfirmEmailChangePage({
  searchParams,
}: {
  searchParams: { token?: string };
}) {
  return (
    <AuthShell title="Confirm new email" subtitle="Confirming the email change you requested from your Profile.">
      <ConfirmEmailChangeForm token={searchParams.token ?? null} />
    </AuthShell>
  );
}
