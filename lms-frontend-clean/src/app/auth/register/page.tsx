import type { Metadata } from 'next';
import Link from 'next/link';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';

import { authOptions } from '@/lib/auth';
import { serverGetOrNull } from '@/lib/server/api';
import { LMSLogo } from '@/components/ui/LMSLogo';
import { Card } from '@/components/ui';
import { RegisterForm } from '@/components/auth/RegisterForm';

export const metadata: Metadata = { title: 'Create Account' };

const ROLE_REDIRECTS: Record<string, string> = {
  ADMIN: '/dashboard/admin',
  HR: '/dashboard/hr',
  EMPLOYEE: '/dashboard/employee',
};

export default async function RegisterPage() {
  const session = await getServerSession(authOptions);
  if (session?.user?.role) {
    redirect(ROLE_REDIRECTS[session.user.role] ?? '/dashboard');
  }

  const status = await serverGetOrNull<{ selfRegistrationEnabled: boolean }>('/auth/registration-status');
  const open = status?.selfRegistrationEnabled !== false;

  return (
    <main className="relative z-10 flex min-h-screen items-center justify-center p-6 text-text">
      <Card glow padding="none" className="w-full max-w-[480px] animate-panel-in p-8 sm:p-10">
        <div className="mb-8">
          <LMSLogo size="lg" showTagline />
        </div>

        <h1 className="mb-1.5 font-display text-3xl font-extrabold tracking-tight text-text">
          Create account
        </h1>
        <p className="mb-8 text-sm font-medium text-text2">
          {open ? 'Enter your details and your administrator will approve your account' : 'Sign-up is currently closed'}
        </p>

        {open ? <RegisterForm /> : (
          <div role="status" className="rounded-cin border border-amber/30 bg-amber/[0.06] p-4 text-[13px] font-semibold leading-relaxed text-amber">
            Self-registration is turned off. Please ask your HR team or administrator to invite you.
          </div>
        )}

        <div className="my-6 flex items-center gap-3 text-[11px] font-bold uppercase tracking-wider text-text3">
          <div className="h-px flex-1 bg-border" />
          <span>or</span>
          <div className="h-px flex-1 bg-border" />
        </div>

        <p className="text-center text-sm font-semibold text-text2">
          Already have an account?{' '}
          <Link href="/auth/login" className="font-extrabold text-cyan hover:underline">
            Sign in
          </Link>
        </p>

        <div className="mt-6 rounded-cin border border-border bg-cyan-dimmer p-4 text-xs leading-relaxed text-text2">
          <strong className="text-cyan">What happens next?</strong> Once your administrator
          approves your request, you&apos;ll be able to sign in using your Google or Microsoft
          work account — no password required.
        </div>

        <p className="mt-8 text-center text-[11px] font-semibold text-text3">
          Powered by <span className="font-extrabold text-text2">ViralgaraJ (Pvt) Ltd</span>
        </p>
      </Card>
    </main>
  );
}
