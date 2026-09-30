import Link from 'next/link';

import { LoginForm } from '@/components/auth/LoginForm';
import { OAUTH_PROVIDERS } from '@/lib/auth';

export default function LoginPage({ searchParams }: { searchParams: { reason?: string; error?: string; expired?: string } }) {
  const reason = searchParams.reason ?? (searchParams.expired ? 'EXPIRED' : undefined);
  return (
    <main className="relative z-20 flex min-h-screen items-center justify-center px-4 py-6">
      <div className="w-full max-w-[420px] space-y-5 rounded-cin-xl bg-panel p-8 shadow-glow panel-glass animate-panel-in">
        {/* Logo */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-cin border border-border2 bg-gradient-to-br from-cyan/35 to-violet/25 text-xl shadow-glow inset-glow">
            📚
          </div>
          <div className="font-display text-xl font-extrabold tracking-tight text-text glow-text-cyan">LearnIQ</div>
        </div>

        {/* Heading */}
        <div>
          <h1 className="mb-1 font-display text-3xl font-extrabold tracking-tight text-text">Welcome back</h1>
          <p className="text-xs font-semibold text-text2">Sign in to your account to continue learning</p>
        </div>

        {/* Credentials form */}
        <LoginForm reason={reason} errorCode={searchParams.error} oauth={OAUTH_PROVIDERS} />

        {/* Signup link */}
        <p className="text-center text-sm font-semibold text-text2">
          Don&apos;t have an account?{' '}
          <Link href="/auth/register" className="cursor-pointer font-extrabold text-cyan glow-text-cyan hover:underline">
            Create one
          </Link>
        </p>

        {/* Footer */}
        <p className="text-center text-xs font-semibold text-text3">
          Powered by <span className="font-extrabold text-text2">LearnIQ</span>
        </p>
      </div>
    </main>
  );
}
