'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { signOut } from 'next-auth/react';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';

import { accountApi } from '@/lib/services/account';
import { ApiError } from '@/lib/services/http';

type Status = 'confirming' | 'done' | 'error';

export function ConfirmEmailChangeForm({ token }: { token: string | null }) {
  const [status, setStatus] = useState<Status>('confirming');
  const [error, setError] = useState<string | null>(null);
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return; // StrictMode/dev double-invoke would otherwise burn the one-time token.
    ran.current = true;
    if (!token) {
      setStatus('error');
      setError('This confirmation link is invalid or incomplete.');
      return;
    }
    accountApi
      .confirmEmailChange(token)
      .then(() => {
        setStatus('done');
        // The change revoked every session; drop the (now stale) local one too.
        signOut({ redirect: false });
      })
      .catch((err) => {
        setStatus('error');
        setError(
          err instanceof ApiError
            ? 'This confirmation link is invalid or has expired. Request the email change again from your Profile.'
            : 'Something went wrong. Please try again.',
        );
      });
  }, [token]);

  if (status === 'confirming') {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <Loader2 size={22} className="animate-spin text-cyan" />
        <p className="text-sm font-semibold text-text2">Confirming your new email…</p>
      </div>
    );
  }

  if (status === 'done') {
    return (
      <div className="space-y-5">
        <div className="flex gap-3 rounded-cin-lg border border-teal/30 bg-teal/10 p-4 text-sm text-teal animate-fade-slide">
          <CheckCircle2 size={16} className="mt-0.5 flex-shrink-0" />
          <p className="font-semibold">Your email has been updated. Sign in with your new address.</p>
        </div>
        <Link href="/auth/login"
          className="block w-full rounded-cin-lg bg-gradient-to-r from-cyan to-violet px-4 py-2.5 text-center text-sm font-bold text-white transition-all hover:shadow-glow">
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex gap-3 rounded-cin-lg border border-rose/30 bg-rose/10 p-4 text-sm text-rose animate-fade-slide">
        <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
        <p className="font-semibold">{error}</p>
      </div>
      <Link href="/auth/login"
        className="block w-full rounded-cin-lg border border-border2 px-4 py-2.5 text-center text-sm font-bold text-text2 transition-all hover:text-text">
        Back to sign in
      </Link>
    </div>
  );
}
