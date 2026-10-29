import Link from 'next/link';

import { AuthShell } from '@/components/auth/AuthShell';
import { LoginForm } from '@/components/auth/LoginForm';
import { SignInSupport } from '@/components/auth/SignInSupport';
import { serverGetOrNull } from '@/lib/server/api';
import type { SupportContact } from '@/lib/services/support';
import { OAUTH_PROVIDERS } from '@/lib/auth';

export default async function LoginPage(props: { searchParams: Promise<{ reason?: string; error?: string; expired?: string }> }) {
  const searchParams = await props.searchParams;
  const reason = searchParams.reason ?? (searchParams.expired ? 'EXPIRED' : undefined);
  // Nothing (204) unless an admin set a support contact and allowed it here.
  const support = await serverGetOrNull<SupportContact>('/auth/support-contact');
  return (
    <AuthShell title="Welcome back" subtitle="Sign in to your account to continue learning">
      <LoginForm reason={reason} errorCode={searchParams.error} oauth={OAUTH_PROVIDERS} />

      <div className="space-y-2.5">
        <p className="text-center text-sm font-semibold text-text2">
          Don&apos;t have an account?{' '}
          <Link href="/auth/register" className="font-extrabold text-cyan hover:underline">
            Create one
          </Link>
        </p>

        <SignInSupport contact={support} />
      </div>
    </AuthShell>
  );
}
