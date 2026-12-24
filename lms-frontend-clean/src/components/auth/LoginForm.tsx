'use client';

import { useState } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AlertCircle, Info, Laptop, Lock, LogOut, Mail, ShieldAlert } from 'lucide-react';

import { Button, Field, Input, PasswordInput } from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  SESSION_END_MESSAGES, decodeMfaChallenge, decodeMfaError, decodeSessionLimit, decodeSignInNotice, decodeThrottled,
  ensureDeviceId, markBrowserSession, type MfaChallengePayload, type SessionLimitPayload,
} from '@/lib/deviceSession';
import { MfaStep } from './MfaStep';

interface LoginFormProps {
  /** Why the last session ended (?reason=…), shown above the form. */
  reason?: string;
  /** NextAuth error code from the URL (e.g. an OAuth sign-in refused by the device limit). */
  errorCode?: string;
  /** Single sign-on providers set up on this server; a button is shown for each. */
  oauth?: { google: boolean; microsoft: boolean };
}

function lastSeen(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 2) return 'active now';
  if (mins < 60) return `active ${mins} min ago`;
  const hours = Math.round(mins / 60);
  return hours < 24 ? `active ${hours} h ago` : `active ${Math.round(hours / 24)} d ago`;
}

export function LoginForm({ reason, errorCode, oauth }: LoginFormProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    errorCode === 'SessionLimitOAuth'
      ? "You're already signed in on the maximum number of devices. Sign out on one of them, or ask your administrator to sign one out, then try again."
      : null,
  );
  // Set when the sign-in reached the device limit: BLOCK_NEW refuses it, SIGN_OUT_OLDEST
  // asks which device(s) to sign out first.
  const [limit, setLimit] = useState<SessionLimitPayload | null>(null);
  const [evict, setEvict] = useState<Set<string>>(new Set());
  // Admins: after the password, the two-factor step (code, or first-time setup).
  const [mfa, setMfa] = useState<MfaChallengePayload | null>(null);
  const router = useRouter();

  const notice = !error && !limit && reason ? SESSION_END_MESSAGES[reason] ?? SESSION_END_MESSAGES.EXPIRED : null;

  /**
   * One sign-in call. Once an admin is on the two-factor step, it sends the challenge (and the
   * code) instead of the password; the device-limit retry then resends the challenge alone.
   */
  const attempt = async (evictIds: string[] = [], second: { code?: string; recoveryCode?: string } = {}) => {
    setError(null);
    setLoading(true);
    ensureDeviceId(); // the server reads it from the cookie to recognise this browser
    markBrowserSession(); // without "Keep me signed in", the sign-in ends when this cookie does

    try {
      const result = await signIn('credentials', {
        ...(mfa
          ? { mfaToken: mfa.mfaToken, code: second.code ?? '', recoveryCode: second.recoveryCode ?? '' }
          : { email, password }),
        evictSessionIds: evictIds.join(','),
        rememberMe: String(rememberMe),
        redirect: false,
        callbackUrl: '/dashboard',
      });

      if (result?.error) {
        const challenge = decodeMfaChallenge(result.error);
        const mfaError = decodeMfaError(result.error);
        const blocked = decodeSessionLimit(result.error);
        if (challenge) {
          setLimit(null);
          setMfa(challenge);
        } else if (mfaError) {
          setLimit(null);
          if (mfaError.kind === 'EXPIRED') setMfa(null); // start again from the password
          setError(mfaError.message);
        } else if (blocked) {
          setLimit(blocked);
          // The least recently used are preselected; the user can choose others instead.
          setEvict(new Set(blocked.mode === 'SIGN_OUT_OLDEST' ? blocked.suggestedSessionIds : []));
        } else {
          setLimit(null);
          setError(decodeThrottled(result.error) ?? decodeSignInNotice(result.error)
            ?? 'Invalid email or password. Please try again.');
        }
        setLoading(false);
        return;
      }

      if (result?.url) {
        router.push(result.url);
      }
    } catch {
      setError('An unexpected error occurred. Please try again.');
      setLoading(false);
    }
  };

  const signInWith = (provider: 'google' | 'azure-ad') => {
    setError(null);
    setLoading(true);
    ensureDeviceId();
    void signIn(provider, { callbackUrl: '/dashboard' });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    attempt();
  };

  const toggle = (id: string) => setEvict((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const cancelLimit = () => { setLimit(null); setEvict(new Set()); setError(null); setMfa(null); };
  const backToPassword = (message: string | null = null) => { setMfa(null); setLimit(null); setError(message); };

  if (limit?.mode === 'BLOCK_NEW') {
    return (
      <div className="space-y-4 animate-fade-slide">
        <div role="alert" className="flex gap-3 rounded-cin-lg border border-rose/30 bg-rose/10 p-4 text-sm text-rose">
          <ShieldAlert size={16} className="mt-0.5 flex-shrink-0" />
          <p className="font-semibold">{limit.message}</p>
        </div>

        <div className="space-y-2">
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-text3">You&apos;re signed in on</p>
          <ul className="space-y-2" aria-label="Devices you're signed in on">
            {limit.devices.map((d) => (
              <li key={d.id} className="flex items-center gap-3 rounded-cin-lg border border-border bg-cyan-dimmer px-3.5 py-3">
                <Laptop size={16} className="shrink-0 text-text3" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-bold text-text">{d.deviceLabel}</span>
                  <span className="block text-[11.5px] font-medium text-text3">
                    {lastSeen(d.lastSeenAt)}{d.ip ? ` · ${d.ip}` : ''}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <p className="flex items-start gap-2 pt-1 text-[12px] font-medium leading-relaxed text-text3">
            <Lock size={13} className="mt-0.5 shrink-0" />
            Your organisation doesn&apos;t allow signing a device out from here. Sign out on that device, or ask your
            administrator to sign it out for you.
          </p>
        </div>

        {error && <p className="text-[12.5px] font-semibold text-rose">{error}</p>}

        <Button type="button" size="lg" loading={loading} onClick={() => attempt()} className="w-full">
          {loading ? 'Signing in…' : 'Try again'}
        </Button>
        <button type="button" onClick={cancelLimit} className="w-full text-center text-xs font-bold text-text3 hover:text-text">
          Back to sign in
        </button>
      </div>
    );
  }

  if (limit) {
    const enough = evict.size >= limit.signOutCount;
    return (
      <div className="space-y-4 animate-fade-slide">
        <div role="alert" className="flex gap-3 rounded-cin-lg border border-amber/30 bg-amber/10 p-4 text-sm text-amber">
          <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
          <p className="font-semibold">{limit.message}</p>
        </div>

        <fieldset className="space-y-2">
          <legend className="mb-2 text-xs font-bold uppercase tracking-wider text-text3">
            {limit.signOutCount === 1 ? 'Device to sign out' : `Devices to sign out (${limit.signOutCount})`}
          </legend>
          {limit.devices.map((d) => {
            const picked = evict.has(d.id);
            return (
              <label
                key={d.id}
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-cin-lg border px-3.5 py-3 transition-colors',
                  picked ? 'border-amber/40 bg-amber/10' : 'border-border bg-cyan-dimmer hover:border-border2',
                )}
              >
                <input
                  type="checkbox"
                  checked={picked}
                  onChange={() => toggle(d.id)}
                  className="h-4 w-4 accent-cyan"
                  aria-label={`Sign out ${d.deviceLabel}`}
                />
                <Laptop size={16} className="shrink-0 text-text3" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-bold text-text">{d.deviceLabel}</span>
                  <span className="block text-[11.5px] font-medium text-text3">
                    {lastSeen(d.lastSeenAt)}{d.ip ? ` · ${d.ip}` : ''}
                  </span>
                </span>
                {picked && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber/15 px-2 py-0.5 text-[10.5px] font-extrabold text-amber">
                    <LogOut size={11} /> Will be signed out
                  </span>
                )}
              </label>
            );
          })}
        </fieldset>

        {!enough && (
          <p className="text-[12px] font-semibold text-text3">
            Choose {limit.signOutCount === 1 ? 'a device' : `${limit.signOutCount} devices`} to sign out.
          </p>
        )}
        {error && <p className="text-[12.5px] font-semibold text-rose">{error}</p>}

        <Button
          type="button"
          size="lg"
          loading={loading}
          disabled={!enough}
          onClick={() => attempt(Array.from(evict))}
          className="w-full"
        >
          {loading ? 'Signing in…' : evict.size > 1 ? `Sign out ${evict.size} devices & sign in` : 'Sign out & sign in'}
        </Button>
        <button type="button" onClick={cancelLimit} className="w-full text-center text-xs font-bold text-text3 hover:text-text">
          Cancel
        </button>
      </div>
    );
  }

  if (mfa) {
    return (
      <MfaStep
        challenge={mfa}
        loading={loading}
        error={error}
        onVerify={(input) => attempt([], input)}
        onEnrolled={() => attempt()}
        onExpired={(message) => backToPassword(message)}
        onBack={() => backToPassword()}
      />
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {notice && (
        <div className="flex gap-3 rounded-cin-lg border border-cyan/30 bg-cyan/10 p-4 text-sm text-cyan animate-fade-slide">
          <Info size={16} className="mt-0.5 flex-shrink-0" />
          <p className="font-semibold">{notice}</p>
        </div>
      )}

      {error && (
        <div className="flex gap-3 bg-rose/10 border border-rose/30 rounded-cin-lg p-4 text-sm text-rose animate-fade-slide">
          <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
          <p className="font-semibold">{error}</p>
        </div>
      )}

      <Field label="Email Address" htmlFor="login-email">
        <Input
          id="login-email"
          icon={Mail}
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
          disabled={loading}
        />
      </Field>

      <Field
        label="Password"
        htmlFor="login-password"
        aside={<Link href="/auth/forgot-password" className="text-xs font-bold text-cyan hover:underline">Forgot?</Link>}
      >
        <PasswordInput
          id="login-password"
          icon={Lock}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          autoComplete="current-password"
          disabled={loading}
        />
      </Field>

      {/* Unticked: the sign-in ends when the browser closes (middleware), and after 12 hours at most (server). */}
      <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-text2">
        <input
          type="checkbox"
          checked={rememberMe}
          onChange={(e) => setRememberMe(e.target.checked)}
          className="h-4 w-4 accent-cyan"
          disabled={loading}
        />
        Keep me signed in
      </label>

      <Button type="submit" size="lg" loading={loading} disabled={!email || !password} className="mt-2 w-full">
        {loading ? 'Signing in…' : 'Sign In'}
      </Button>

      {(oauth?.google || oauth?.microsoft) && (
        <>
          <div className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-wider text-text3">
            <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
          </div>
          <div className="space-y-2.5">
            {oauth.google && (
              <Button type="button" variant="secondary" size="lg" onClick={() => signInWith('google')} disabled={loading} className="w-full">
                Continue with Google
              </Button>
            )}
            {oauth.microsoft && (
              <Button type="button" variant="secondary" size="lg" onClick={() => signInWith('azure-ad')} disabled={loading} className="w-full">
                Continue with Microsoft
              </Button>
            )}
          </div>
        </>
      )}
    </form>
  );
}
