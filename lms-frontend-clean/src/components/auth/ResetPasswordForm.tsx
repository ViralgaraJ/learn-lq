'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, Loader2, Lock } from 'lucide-react';

import { accountApi } from '@/lib/services/account';
import { ApiError } from '@/lib/services/http';
import { describePasswordError, passwordProblem } from '@/lib/passwordPolicy';
import { cn } from '@/lib/utils';

const INPUT =
  'w-full bg-cyan-dimmer border border-border rounded-cin-lg pl-10 pr-4 py-2.5 text-text placeholder:text-text3 focus:outline-none focus:border-border2 focus:shadow-glow transition-all';

export function ResetPasswordForm({ token }: { token: string | null }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!token) {
      setError('This reset link is invalid or incomplete.');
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
      await accountApi.resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? describePasswordError(err, 'This reset link is invalid or has expired. Request a new one.')
          : 'Something went wrong. Please try again.',
      );
      setLoading(false);
    }
  };

  if (done) {
    return (
      <div className="space-y-5">
        <div className="flex gap-3 rounded-cin-lg border border-teal/30 bg-teal/10 p-4 text-sm text-teal animate-fade-slide">
          <CheckCircle2 size={16} className="mt-0.5 flex-shrink-0" />
          <p className="font-semibold">Your password has been reset. You can now sign in with your new password.</p>
        </div>
        <Link href="/auth/login"
          className="block w-full rounded-cin-lg bg-gradient-to-r from-cyan to-violet px-4 py-2.5 text-center text-sm font-bold text-white transition-all hover:shadow-glow">
          Go to sign in
        </Link>
      </div>
    );
  }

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

      <button type="submit" disabled={loading || !password || !confirm}
        className={cn(
          'flex w-full items-center justify-center gap-2 rounded-cin-lg px-4 py-2.5 text-sm font-bold transition-all duration-200',
          'bg-gradient-to-r from-cyan to-violet text-white hover:shadow-glow disabled:cursor-not-allowed disabled:opacity-50',
        )}>
        {loading ? (<><Loader2 size={16} className="animate-spin" /> Resetting…</>) : 'Reset password'}
      </button>

      <p className="text-center text-sm font-semibold text-text2">
        <Link href="/auth/login" className="font-extrabold text-cyan glow-text-cyan hover:underline">Back to sign in</Link>
      </p>
    </form>
  );
}
