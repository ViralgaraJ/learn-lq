'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, Loader2, Mail } from 'lucide-react';

import { accountApi } from '@/lib/services/account';
import { cn } from '@/lib/utils';

const INPUT =
  'w-full bg-cyan-dimmer border border-border rounded-cin-lg pl-10 pr-4 py-2.5 text-text placeholder:text-text3 focus:outline-none focus:border-border2 focus:shadow-glow transition-all';

export function ForgotPasswordForm() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await accountApi.requestPasswordReset(email);
      setSent(true);
    } catch {
      // The endpoint never reveals whether the account exists; only network/5xx
      // errors land here.
      setError('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (sent) {
    return (
      <div className="space-y-5">
        <div className="flex gap-3 rounded-cin-lg border border-teal/30 bg-teal/10 p-4 text-sm text-teal animate-fade-slide">
          <CheckCircle2 size={16} className="mt-0.5 flex-shrink-0" />
          <p className="font-semibold">
            If an account exists for <span className="font-extrabold">{email}</span>, a password-reset link is on its way.
            Check your inbox.
          </p>
        </div>
        <Link href="/auth/login"
          className="block w-full rounded-cin-lg bg-gradient-to-r from-cyan to-violet px-4 py-2.5 text-center text-sm font-bold text-white transition-all hover:shadow-glow">
          Back to sign in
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
        <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-text3">Email address</label>
        <div className="relative flex items-center">
          <Mail size={16} className="absolute left-3 text-text3" />
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com" className={INPUT} disabled={loading} autoFocus />
        </div>
      </div>

      <button type="submit" disabled={loading || !email}
        className={cn(
          'flex w-full items-center justify-center gap-2 rounded-cin-lg px-4 py-2.5 text-sm font-bold transition-all duration-200',
          'bg-gradient-to-r from-cyan to-violet text-white hover:shadow-glow disabled:cursor-not-allowed disabled:opacity-50',
        )}>
        {loading ? (<><Loader2 size={16} className="animate-spin" /> Sending…</>) : 'Send reset link'}
      </button>

      <p className="text-center text-sm font-semibold text-text2">
        Remembered it?{' '}
        <Link href="/auth/login" className="font-extrabold text-cyan glow-text-cyan hover:underline">Sign in</Link>
      </p>
    </form>
  );
}
