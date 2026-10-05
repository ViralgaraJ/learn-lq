'use client';

import { useState } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AlertCircle, Info, Laptop, Lock, Mail } from 'lucide-react';

import { Button, Field, Input, PasswordInput } from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  SESSION_END_MESSAGES, decodeSessionLimit, decodeSignInNotice, decodeThrottled, ensureDeviceId, markBrowserSession,
  type LimitDevice,
} from '@/lib/deviceSession';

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
      ? "You're already signed in on the maximum number of devices. Sign out on one of them, then try again."
      : null,
  );
  // Set when a BLOCK_NEW device limit refused the sign-in.
  const [limit, setLimit] = useState<{ message: string; devices: LimitDevice[] } | null>(null);
  const [evict, setEvict] = useState<Set<string>>(new Set());
  const router = useRouter();

  const notice = !error && !limit && reason ? SESSION_END_MESSAGES[reason] ?? SESSION_END_MESSAGES.EXPIRED : null;

  const attempt = async (evictIds: string[] = []) => {
    setError(null);
    setLoading(true);
    ensureDeviceId(); // the server reads it from the cookie to recognise this browser
    markBrowserSession(); // without "Keep me signed in", the sign-in ends when this cookie does

    try {
      const result = await signIn('credentials', {
        email,
        password,
        evictSessionIds: evictIds.join(','),
        rememberMe: String(rememberMe),
        redirect: false,
        callbackUrl: '/dashboard',
      });

      if (result?.error) {
        const blocked = decodeSessionLimit(result.error);
        if (blocked) {
          setLimit(blocked);
          setEvict(new Set());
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

  if (limit) {
    return (
      <div className="space-y-4 animate-fade-slide">
        <div className="flex gap-3 rounded-cin-lg border border-amber/30 bg-amber/10 p-4 text-sm text-amber">
          <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
          <p className="font-semibold">{limit.message}</p>
        </div>

        <fieldset className="space-y-2">
          <legend className="mb-2 text-xs font-bold uppercase tracking-wider text-text3">Sign out a device</legend>
          {limit.devices.map((d) => (
            <label
              key={d.id}
              className={cn(
                'flex cursor-pointer items-center gap-3 rounded-cin-lg border px-3.5 py-3 transition-colors',
                evict.has(d.id) ? 'border-border2 bg-cyan-dim' : 'border-border bg-cyan-dimmer hover:border-border2',
              )}
            >
              <input
                type="checkbox"
                checked={evict.has(d.id)}
                onChange={() => toggle(d.id)}
                className="h-4 w-4 accent-cyan"
              />
              <Laptop size={16} className="shrink-0 text-text3" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-bold text-text">{d.deviceLabel}</span>
                <span className="block text-[11.5px] font-medium text-text3">
                  {lastSeen(d.lastSeenAt)}{d.ip ? ` · ${d.ip}` : ''}
                </span>
              </span>
            </label>
          ))}
        </fieldset>

        {error && <p className="text-[12.5px] font-semibold text-rose">{error}</p>}

        <Button
          type="button"
          size="lg"
          loading={loading}
          disabled={evict.size === 0}
          onClick={() => attempt(Array.from(evict))}
          className="w-full"
        >
          {loading ? 'Signing in…' : 'Sign out selected & sign in'}
        </Button>
        <button
          type="button"
          onClick={() => { setLimit(null); setEvict(new Set()); }}
          className="w-full text-center text-xs font-bold text-text3 hover:text-text"
        >
          Cancel
        </button>
      </div>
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
