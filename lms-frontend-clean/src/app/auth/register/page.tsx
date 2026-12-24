import type { Metadata } from 'next';
import Link from 'next/link';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';

import { authOptions } from '@/lib/auth';
import { serverGetOrNull } from '@/lib/server/api';
import { AuthShell } from '@/components/auth/AuthShell';
import { RegisterForm } from '@/components/auth/RegisterForm';
import { LegalNotice } from '@/components/auth/LegalNotice';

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
    <AuthShell
      title="Create account"
      subtitle={open ? 'Enter your details and your administrator will approve your account' : 'Sign-up is currently closed'}
    >
      {open ? <><RegisterForm /><LegalNotice /></> : (
        <div role="status" className="rounded-cin-lg border border-amber/30 bg-amber/10 p-4 text-sm font-semibold leading-relaxed text-amber">
          Self-registration is turned off. Please ask your HR team or administrator to invite you.
        </div>
      )}

      <p className="text-center text-sm font-semibold text-text2">
        Already have an account?{' '}
        <Link href="/auth/login" className="font-extrabold text-cyan hover:underline">
          Sign in
        </Link>
      </p>

      <div className="rounded-cin-lg border border-border bg-cyan-dimmer p-4 text-xs leading-relaxed text-text2">
        <strong className="text-cyan">What happens next?</strong> Once your administrator
        approves your request, you&apos;ll be able to sign in using your Google or Microsoft
        work account — no password required.
      </div>
    </AuthShell>
  );
}
