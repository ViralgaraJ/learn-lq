'use client';

import { useState } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AlertCircle, Eye, EyeOff, Info, Laptop, Loader2, Lock, Mail } from 'lucide-react';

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
  const [showPassword, setShowPassword] = useState(false);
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

        <button
          type="button"
          disabled={loading || evict.size === 0}
          onClick={() => attempt(Array.from(evict))}
          className={cn(
            'w-full py-2.5 px-4 rounded-cin-lg font-bold text-sm transition-all duration-200',
            'bg-gradient-to-r from-cyan to-violet hover:shadow-glow',
            'text-white disabled:opacity-50 disabled:cursor-not-allowed',
            'flex items-center justify-center gap-2',
          )}
        >
          {loading ? <><Loader2 size={16} className="animate-spin" /> Signing in...</> : 'Sign out selected & sign in'}
        </button>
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
    <form onSubmit={handleSubmit} className="space-y-5">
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

      {/* Email Field */}
      <div>
        <label className="block text-xs font-bold uppercase tracking-wider text-text3 mb-2">
          Email Address
        </label>
        <div className="relative flex items-center">
          <Mail size={16} className="absolute left-3 text-text3" />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full bg-cyan-dimmer border border-border rounded-cin-lg pl-10 pr-4 py-2.5 text-text placeholder:text-text3 focus:outline-none focus:border-border2 focus:shadow-glow transition-all"
            disabled={loading}
          />
        </div>
      </div>

      {/* Password Field */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="block text-xs font-bold uppercase tracking-wider text-text3">
            Password
          </label>
          <Link href="/auth/forgot-password" className="text-xs font-bold text-cyan hover:underline">
            Forgot?
          </Link>
        </div>
        <div className="relative flex items-center">
          <Lock size={16} className="absolute left-3 text-text3" />
          <input
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            autoComplete="current-password"
            className="w-full bg-cyan-dimmer border border-border rounded-cin-lg pl-10 pr-11 py-2.5 text-text placeholder:text-text3 focus:outline-none focus:border-border2 focus:shadow-glow transition-all"
            disabled={loading}
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            title={showPassword ? 'Hide password' : 'Show password'}
            className="absolute right-3 text-text3 hover:text-text"
            disabled={loading}
          >
            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </div>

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

      {/* Sign In Button */}
      <button
        type="submit"
        disabled={loading || !email || !password}
        className={cn(
          'w-full py-2.5 px-4 rounded-cin-lg font-bold text-sm transition-all duration-200',
          'bg-gradient-to-r from-cyan to-violet hover:shadow-glow',
          'text-white disabled:opacity-50 disabled:cursor-not-allowed',
          'flex items-center justify-center gap-2',
        )}
      >
        {loading ? (
          <>
            <Loader2 size={16} className="animate-spin" />
            Signing in...
          </>
        ) : (
          'Sign In'
        )}
      </button>

      {(oauth?.google || oauth?.microsoft) && (
        <>
          <div className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-wider text-text3">
            <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
          </div>
          <div className="space-y-2.5">
            {oauth.google && (
              <button type="button" onClick={() => signInWith('google')} disabled={loading}
                className="w-full rounded-cin-lg border border-border bg-cyan-dimmer px-4 py-2.5 text-sm font-bold text-text transition-all hover:border-border2 disabled:opacity-50">
                Continue with Google
              </button>
            )}
            {oauth.microsoft && (
              <button type="button" onClick={() => signInWith('azure-ad')} disabled={loading}
                className="w-full rounded-cin-lg border border-border bg-cyan-dimmer px-4 py-2.5 text-sm font-bold text-text transition-all hover:border-border2 disabled:opacity-50">
                Continue with Microsoft
              </button>
            )}
          </div>
        </>
      )}
    </form>
  );
}
