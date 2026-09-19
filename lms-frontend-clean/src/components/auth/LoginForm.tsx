'use client';

import { useState } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, Laptop, Loader2, Mail, Lock, Smartphone } from 'lucide-react';

import { cn } from '@/lib/utils';
import { deviceRequestApi, type DeviceView } from '@/lib/services/devices';

const DEVICE_LIMIT_PREFIX = 'DEVICE_LIMIT:';

export function LoginForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  // Device-limit recovery flow — replaces the form once triggered.
  const [deviceRequestToken, setDeviceRequestToken] = useState<string | null>(null);
  const [devices, setDevices] = useState<DeviceView[] | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const result = await signIn('credentials', {
        email,
        password,
        redirect: false,
        callbackUrl: '/dashboard',
      });

      if (result?.error?.startsWith(DEVICE_LIMIT_PREFIX)) {
        const token = result.error.slice(DEVICE_LIMIT_PREFIX.length);
        setLoading(false);
        try {
          const list = await deviceRequestApi.context(token);
          setDeviceRequestToken(token);
          setDevices(list);
        } catch {
          setError('You’ve reached the device limit for this account, and we couldn’t load your devices. Please try again.');
        }
        return;
      }

      if (result?.error) {
        setError('Invalid email or password. Please try again.');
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

  if (deviceRequestToken && devices) {
    return (
      <DeviceLimitPicker
        token={deviceRequestToken}
        devices={devices}
        onBack={() => { setDeviceRequestToken(null); setDevices(null); }}
      />
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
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
            placeholder="you@company.com"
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
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full bg-cyan-dimmer border border-border rounded-cin-lg pl-10 pr-4 py-2.5 text-text placeholder:text-text3 focus:outline-none focus:border-border2 focus:shadow-glow transition-all"
            disabled={loading}
          />
        </div>
      </div>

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
    </form>
  );
}

function DeviceLimitPicker({ token, devices, onBack }: { token: string; devices: DeviceView[]; onBack: () => void }) {
  const [selected, setSelected] = useState<string>(devices[0]?.id ?? '');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!selected) return;
    setSubmitting(true);
    setError(null);
    try {
      await deviceRequestApi.create(token, selected, note.trim() || undefined);
      setSubmitted(true);
    } catch {
      setError('Could not send your request. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="space-y-4">
        <div className="flex gap-3 rounded-cin-lg border border-teal/30 bg-teal/10 p-4 text-sm text-teal">
          <CheckCircle2 size={16} className="mt-0.5 flex-shrink-0" />
          <p className="font-semibold">
            Request sent. Once your administrator approves it, that device will be signed out
            and you can sign in here.
          </p>
        </div>
        <button type="button" onClick={onBack} className="text-xs font-bold text-cyan hover:underline">
          &larr; Back to sign in
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex gap-3 rounded-cin-lg border border-amber/30 bg-amber/10 p-4 text-sm text-amber">
        <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
        <p className="font-semibold">
          You&apos;re already signed in on the maximum number of devices for this account. Pick
          one below to request signing it out — your administrator needs to approve it.
        </p>
      </div>

      {error && (
        <div className="flex gap-3 bg-rose/10 border border-rose/30 rounded-cin-lg p-4 text-sm text-rose">
          <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
          <p className="font-semibold">{error}</p>
        </div>
      )}

      <div className="space-y-2">
        {devices.map((d) => (
          <label
            key={d.id}
            className={cn(
              'flex cursor-pointer items-start gap-3 rounded-cin-lg border p-3 transition-all',
              selected === d.id ? 'border-cyan bg-cyan-dimmer' : 'border-border hover:border-border2',
            )}
          >
            <input
              type="radio"
              name="device"
              value={d.id}
              checked={selected === d.id}
              onChange={() => setSelected(d.id)}
              className="mt-1"
            />
            {d.label.toLowerCase().includes('ios') || d.label.toLowerCase().includes('android')
              ? <Smartphone size={16} className="mt-0.5 flex-shrink-0 text-text3" />
              : <Laptop size={16} className="mt-0.5 flex-shrink-0 text-text3" />}
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-text">{d.label}</div>
              <div className="text-xs font-medium text-text3">
                {d.ip ? `${d.ip} · ` : ''}Last active {new Date(d.lastActiveAt).toLocaleString()}
              </div>
            </div>
          </label>
        ))}
      </div>

      <div>
        <label className="block text-xs font-bold uppercase tracking-wider text-text3 mb-2">
          Note for your admin (optional)
        </label>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          placeholder="e.g. lost my old laptop"
          className="w-full resize-none rounded-cin-lg border border-border bg-cyan-dimmer px-4 py-2.5 text-sm text-text placeholder:text-text3 focus:border-border2 focus:outline-none"
        />
      </div>

      <div className="flex gap-3">
        <button
          type="button"
          onClick={onBack}
          className="flex-1 rounded-cin-lg border border-border py-2.5 text-sm font-bold text-text2 transition-all hover:border-border2"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={submit}
          disabled={submitting || !selected}
          className={cn(
            'flex flex-1 items-center justify-center gap-2 rounded-cin-lg py-2.5 text-sm font-bold text-white transition-all',
            'bg-gradient-to-r from-cyan to-violet hover:shadow-glow disabled:opacity-50 disabled:cursor-not-allowed',
          )}
        >
          {submitting ? <Loader2 size={16} className="animate-spin" /> : null}
          Request sign-out
        </button>
      </div>
    </div>
  );
}
