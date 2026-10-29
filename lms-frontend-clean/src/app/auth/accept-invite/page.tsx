import type { Metadata } from 'next';

import { AuthShell } from '@/components/auth/AuthShell';
import { AcceptInviteForm } from '@/components/auth/AcceptInviteForm';

export const metadata: Metadata = { title: 'Set your password' };

export default async function AcceptInvitePage(props: {
  searchParams: Promise<{ token?: string }>;
}) {
  const searchParams = await props.searchParams;
  return (
    <AuthShell title="Set your password" subtitle="Choose a password to activate your account and sign in.">
      <AcceptInviteForm token={searchParams.token ?? null} />
    </AuthShell>
  );
}
