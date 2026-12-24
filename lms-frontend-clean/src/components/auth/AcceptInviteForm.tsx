'use client';

import { useState } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AlertCircle, Loader2, Lock } from 'lucide-react';

import { LegalNotice } from '@/components/auth/LegalNotice';
import { ensureDeviceId } from '@/lib/deviceSession';
import { accountApi } from '@/lib/services/account';
import { ApiError } from '@/lib/services/http';
import { describePasswordError, passwordProblem } from '@/lib/passwordPolicy';
import { cn } from '@/lib/utils';

const INPUT =
  'w-full bg-cyan-dimmer border border-border rounded-cin-lg pl-10 pr-4 py-2.5 text-text placeholder:text-text3 focus:outline-none focus:border-border2 focus:shadow-glow transition-all';

export function AcceptInviteForm({ token }: { token: string | null }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!token) {
      setError('This invite link is invalid or incomplete.');
      return;
    }
    const problem = passwordProblem(password);
    if (problem) {
      setError(problem);
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const result = await accountApi.acceptInvite(token, password);
      // Password is now set + account activated — sign in with the same creds.
      ensureDeviceId();
      const signInResult = await signIn('credentials', {
        email: result.user.email,
        password,
        redirect: false,
        callbackUrl: '/dashboard',
      });
      if (signInResult?.error) {
        // Account is set up; just send them to log in manually.
        router.push('/auth/login');
        return;
      }
      router.push(signInResult?.url ?? '/dashboard');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? describePasswordError(err, 'This invite link is invalid or has expired. Ask your administrator to resend it.')
          : 'Something went wrong. Please try again.',
      );
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {error && (
        <div className="flex gap-3 rounded-cin-lg border border-rose/30 bg-rose/10 p-4 text-sm text-rose animate-fade-slide">
          <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
          <p className="font-semibold">{error}</p>
        </div>
      )}

      <div>
        <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-text3">New password</label>
        <div className="relative flex items-center">
          <Lock size={16} className="absolute left-3 text-text3" />
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 10 characters" className={INPUT} disabled={loading} autoFocus />
        </div>
      </div>

      <div>
        <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-text3">Confirm password</label>
        <div className="relative flex items-center">
          <Lock size={16} className="absolute left-3 text-text3" />
          <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)}
            placeholder="Re-enter your password" className={INPUT} disabled={loading} />
        </div>
      </div>

      <LegalNotice />

      <button type="submit" disabled={loading || !password || !confirm}
        className={cn(
          'flex w-full items-center justify-center gap-2 rounded-cin-lg px-4 py-2.5 text-sm font-bold transition-all duration-200',
          'bg-gradient-to-r from-cyan to-violet text-white hover:shadow-glow disabled:cursor-not-allowed disabled:opacity-50',
        )}>
        {loading ? (<><Loader2 size={16} className="animate-spin" /> Setting up…</>) : 'Set password & sign in'}
      </button>

      <p className="text-center text-sm font-semibold text-text2">
        Already set up?{' '}
        <Link href="/auth/login" className="font-extrabold text-cyan glow-text-cyan hover:underline">Sign in</Link>
      </p>
    </form>
  );
}
