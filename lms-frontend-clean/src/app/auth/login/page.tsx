import Link from 'next/link';

import { AuthShell } from '@/components/auth/AuthShell';
import { LoginForm } from '@/components/auth/LoginForm';
import { OAUTH_PROVIDERS } from '@/lib/auth';

export default function LoginPage({ searchParams }: { searchParams: { reason?: string; error?: string; expired?: string } }) {
  const reason = searchParams.reason ?? (searchParams.expired ? 'EXPIRED' : undefined);
  return (
    <AuthShell title="Welcome back" subtitle="Sign in to your account to continue learning">
      <LoginForm reason={reason} errorCode={searchParams.error} oauth={OAUTH_PROVIDERS} />

      <p className="text-center text-sm font-semibold text-text2">
        Don&apos;t have an account?{' '}
        <Link href="/auth/register" className="font-extrabold text-cyan hover:underline">
          Create one
        </Link>
      </p>
    </AuthShell>
  );
}
