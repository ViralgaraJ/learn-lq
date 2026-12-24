'use client';

import { useId, useState } from 'react';
import { signOut } from 'next-auth/react';
import { AlertCircle, CheckCircle2, KeyRound, Mail, X } from 'lucide-react';

import { Button, Card, Field, Input, PasswordInput } from '@/components/ui';
import { accountApi } from '@/lib/services';
import { ApiError } from '@/lib/services/http';
import { passwordProblem } from '@/lib/passwordPolicy';

interface AccountSecurityCardProps {
  email: string;
  pendingEmail?: string | null;
}

/**
 * Self-service "change my password" / "change my email", from the logged-in Profile
 * page. Both require the current password. A password change revokes every session
 * immediately; an email change only takes effect once the link mailed to the new
 * address is confirmed, so the sign-in email never changes on a typo.
 */
export function AccountSecurityCard({ email, pendingEmail: initialPendingEmail }: AccountSecurityCardProps) {
  return (
    <>
      <PasswordCard email={email} />
      <EmailCard email={email} initialPendingEmail={initialPendingEmail ?? null} />
    </>
  );
}

function PasswordCard({ email }: { email: string }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [status, setStatus] = useState<'idle' | 'saving' | 'done'>('idle');
  const id = useId(); // ties each label to its input
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const problem = passwordProblem(newPassword, email);
    if (problem) {
      setError(problem);
      return;
    }
    if (newPassword !== confirm) {
      setError('New passwords do not match.');
      return;
    }
    setStatus('saving');
    try {
      await accountApi.changePassword(currentPassword, newPassword);
      setStatus('done');
      // Every refresh token was just revoked server-side; drop the local session too.
      setTimeout(() => signOut({ callbackUrl: '/auth/login?passwordChanged=1' }), 1400);
    } catch (e) {
      setStatus('idle');
      setError(
        e instanceof ApiError && e.status === 401
          ? 'Current password is incorrect.'
          : e instanceof ApiError || e instanceof Error
            ? e.message
            : 'Could not change your password. Please try again.',
      );
    }
  };

  if (status === 'done') {
    return (
      <Card padding="lg" className="space-y-3">
        <div className="flex items-center gap-2.5">
          <CheckCircle2 size={18} className="text-teal" />
          <h2 className="font-display text-lg font-extrabold text-text">Password changed</h2>
        </div>
        <p className="text-[13px] font-medium text-text2">Signing you out so you can sign back in with your new password…</p>
      </Card>
    );
  }

  return (
    <Card padding="lg" className="space-y-4">
      <div className="flex items-center gap-2.5">
        <KeyRound size={18} className="text-cyan" />
        <h2 className="font-display text-lg font-extrabold text-text">Password</h2>
      </div>
      <p className="text-[12.5px] font-medium text-text3">
        Changing your password signs you out of every device; you'll sign back in with the new one.
      </p>

      {error && (
        <div role="alert" className="flex gap-2.5 rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">
          <AlertCircle size={15} className="mt-0.5 shrink-0" />{error}
        </div>
      )}

      <form onSubmit={onSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Current password" className="sm:col-span-2" htmlFor={`${id}-current`}>
          <PasswordInput id={`${id}-current`} autoComplete="current-password" required
            value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
        </Field>
        <Field label="New password" hint="At least 10 characters" htmlFor={`${id}-new`}>
          <PasswordInput id={`${id}-new`} autoComplete="new-password" required
            value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
        </Field>
        <Field label="Confirm new password" htmlFor={`${id}-confirm`}>
          <PasswordInput id={`${id}-confirm`} autoComplete="new-password" required
            value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <Button type="submit" loading={status === 'saving'} disabled={status === 'saving' || !currentPassword || !newPassword}>
            {status !== 'saving' && <KeyRound size={14} />}
            Change password
          </Button>
        </div>
      </form>
    </Card>
  );
}

function EmailCard({ email, initialPendingEmail }: { email: string; initialPendingEmail: string | null }) {
  const [pendingEmail, setPendingEmail] = useState(initialPendingEmail);
  const [newEmail, setNewEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [status, setStatus] = useState<'idle' | 'saving' | 'canceling'>('idle');
  const id = useId(); // ties each label to its input
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSent(false);
    setStatus('saving');
    try {
      await accountApi.requestEmailChange(newEmail, currentPassword);
      setPendingEmail(newEmail.trim().toLowerCase());
      setSent(true);
      setNewEmail('');
      setCurrentPassword('');
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 401
          ? 'Current password is incorrect.'
          : e instanceof ApiError || e instanceof Error
            ? e.message
            : 'Could not start the email change. Please try again.',
      );
    } finally {
      setStatus('idle');
    }
  };

  const onCancel = async () => {
    setStatus('canceling');
    try {
      await accountApi.cancelPendingEmail();
      setPendingEmail(null);
      setSent(false);
    } catch {
      setError('Could not cancel the pending change. Please try again.');
    } finally {
      setStatus('idle');
    }
  };

  return (
    <Card padding="lg" className="space-y-4">
      <div className="flex items-center gap-2.5">
        <Mail size={18} className="text-cyan" />
        <h2 className="font-display text-lg font-extrabold text-text">Email address</h2>
      </div>
      <p className="text-[12.5px] font-medium text-text3">
        Signed in as <span className="font-bold text-text2">{email}</span>. A confirmation link is emailed to the
        new address before it takes effect.
      </p>

      {pendingEmail && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-cin border border-amber/30 bg-amber/10 px-4 py-3 text-[13px] font-semibold text-amber">
          <span>Waiting on confirmation for <span className="font-extrabold">{pendingEmail}</span>.</span>
          <Button size="sm" variant="ghost" type="button" onClick={onCancel} loading={status === 'canceling'}>
            <X size={13} /> Cancel
          </Button>
        </div>
      )}

      {sent && (
        <div className="flex gap-2.5 rounded-cin border border-teal/30 bg-teal/10 px-4 py-3 text-[13px] font-semibold text-teal">
          <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
          Check that inbox for a confirmation link — your sign-in email won't change until you click it.
        </div>
      )}

      {error && (
        <div role="alert" className="flex gap-2.5 rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">
          <AlertCircle size={15} className="mt-0.5 shrink-0" />{error}
        </div>
      )}

      <form onSubmit={onSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="New email address" htmlFor={`${id}-email`}>
          <Input id={`${id}-email`} type="email" autoComplete="email" required
            value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="you@example.com" />
        </Field>
        <Field label="Current password" htmlFor={`${id}-password`}>
          <PasswordInput id={`${id}-password`} autoComplete="current-password" required
            value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <Button type="submit" loading={status === 'saving'} disabled={status === 'saving' || !newEmail || !currentPassword}>
            <Mail size={14} />
            Send confirmation link
          </Button>
        </div>
      </form>
    </Card>
  );
}
