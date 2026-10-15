'use client';

import { useCallback, useEffect, useState } from 'react';
import { signOut } from 'next-auth/react';
import { AlertCircle, History, Laptop, LogOut, MonitorSmartphone, Smartphone } from 'lucide-react';

import { Badge, Button, Card, Field, Select } from '@/components/ui';
import { sessionApi, type DeviceSession, type SessionEvent, type UserSessions } from '@/lib/services';
import { cn } from '@/lib/utils';

/** " · 203.0.113.7" for a real address; nothing for the server's own loopback (local development). */
function shownIp(ip?: string | null): string {
  if (!ip || ip === '::1' || ip.startsWith('127.') || ip === '::ffff:127.0.0.1') return '';
  return ` · ${ip}`;
}

// ─── Shared bits ─────────────────────────────────────────────────────────────

function ago(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 2) return 'Active now';
  if (mins < 60) return `Active ${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `Active ${hours} h ago`;
  return `Active ${Math.round(hours / 24)} d ago`;
}

function signedIn(iso: string): string {
  return `Signed in ${new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

function DeviceIcon({ label }: { label: string }) {
  const Icon = /iphone|android/i.test(label) ? Smartphone : /ipad/i.test(label) ? MonitorSmartphone : Laptop;
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-cin border border-border bg-cyan-dimmer text-text2">
      <Icon size={16} />
    </span>
  );
}

function DeviceRow({ s, busy, onSignOut, signOutLabel = 'Sign out' }: {
  s: DeviceSession;
  busy: boolean;
  onSignOut?: () => void;
  signOutLabel?: string;
}) {
  return (
    <li className="flex items-center gap-3 py-3">
      <DeviceIcon label={s.deviceLabel} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-[13px] font-bold text-text">{s.deviceLabel}</span>
          {s.current && <Badge tone="teal" dot>This device</Badge>}
        </div>
        <p className="text-[11.5px] font-medium text-text3">
          {s.current ? 'Active now' : ago(s.lastSeenAt)} · {signedIn(s.createdAt)}{shownIp(s.ip)}
        </p>
      </div>
      {onSignOut && (
        <Button size="sm" variant="ghost" loading={busy} disabled={busy} onClick={onSignOut}>
          <LogOut size={13} /> {signOutLabel}
        </Button>
      )}
    </li>
  );
}

function ErrorLine({ message }: { message: string }) {
  return (
    <p role="alert" className="flex items-center gap-2 text-[12.5px] font-semibold text-rose">
      <AlertCircle size={14} /> {message}
    </p>
  );
}

// ─── Profile: "Your devices" ─────────────────────────────────────────────────

/** Every signed-in device of the current user, with sign-out per device or for all others. */
export function MyDevicesCard() {
  const [sessions, setSessions] = useState<DeviceSession[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    sessionApi.mine().then(setSessions).catch(() => setError('Could not load your devices.'));
  }, []);
  useEffect(load, [load]);

  const signOutOne = async (s: DeviceSession) => {
    setBusy(s.id);
    setError(null);
    try {
      await sessionApi.signOutMine(s.id);
      if (s.current) {
        await signOut({ callbackUrl: '/auth/login?reason=LOGOUT' });
        return;
      }
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not sign that device out.');
    } finally {
      setBusy(null);
    }
  };

  const signOutOthers = async () => {
    setBusy('others');
    setError(null);
    try {
      await sessionApi.signOutOthers();
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not sign the other devices out.');
    } finally {
      setBusy(null);
    }
  };

  const others = (sessions ?? []).filter((s) => !s.current).length;

  return (
    <Card padding="lg" className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold text-text">Your devices</h2>
          <p className="text-[12.5px] font-medium text-text3">
            Where you&apos;re signed in. Sign out any device you don&apos;t recognise, then change your password.
          </p>
        </div>
        {others > 0 && (
          <Button size="sm" variant="secondary" loading={busy === 'others'} disabled={busy !== null} onClick={signOutOthers}>
            Sign out other devices
          </Button>
        )}
      </div>
      {error && <ErrorLine message={error} />}
      {sessions === null && !error ? (
        <div className="h-14 animate-pulse rounded-cin bg-cyan/[0.06]" />
      ) : (
        <ul className="divide-y divide-border">
          {(sessions ?? []).map((s) => (
            <DeviceRow key={s.id} s={s} busy={busy === s.id} onSignOut={() => signOutOne(s)} />
          ))}
        </ul>
      )}
    </Card>
  );
}

// ─── Admin / HR: a user's devices ────────────────────────────────────────────

const EVENT_LABEL: Record<SessionEvent['type'], string> = {
  LOGIN: 'Signed in',
  LOGIN_BLOCKED: 'Sign-in blocked (device limit)',
  LOGOUT: 'Signed out',
  REVOKED: 'Session ended',
  REUSE_DETECTED: 'Session ended (suspicious token reuse)',
};

const REASON_LABEL: Record<string, string> = {
  LIMIT_EVICTED: 'another device took its slot',
  SIGNED_OUT_ELSEWHERE: 'signed out from another device',
  ADMIN: 'by an administrator',
  PASSWORD_CHANGED: 'password changed',
  ACCOUNT_CHANGED: 'account changed',
  REPLACED: 'signed in again on the same browser',
};

function describe(e: SessionEvent): string {
  const base = EVENT_LABEL[e.type] ?? e.type;
  if (e.type === 'REVOKED' && e.detail && REASON_LABEL[e.detail]) {
    return `${base}: ${REASON_LABEL[e.detail]}${e.detail === 'ADMIN' && e.actorName ? ` (${e.actorName})` : ''}`;
  }
  return base;
}

const LIMIT_OPTIONS = [0, 1, 2, 3, 4, 5, 10];

/**
 * A user's signed-in devices, their recent sign-in history, and (admin only)
 * a per-user device-limit exception. Used in the admin user drawer and on the
 * HR employee page.
 */
export function UserDevicesPanel({ userId, canEditLimit }: { userId: string; canEditLimit: boolean }) {
  const [data, setData] = useState<UserSessions | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const load = useCallback(() => {
    sessionApi.forUser(userId).then(setData).catch((e) => setError(e instanceof Error ? e.message : 'Could not load devices.'));
  }, [userId]);
  useEffect(load, [load]);

  const run = async (key: string, task: () => Promise<unknown>) => {
    setBusy(key);
    setError(null);
    try {
      await task();
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  if (!data) {
    return error ? <ErrorLine message={error} /> : <div className="h-14 animate-pulse rounded-cin bg-cyan/[0.06]" />;
  }

  const { policy, sessions } = data;
  const limitText = policy.maxDevices === 0 ? 'Unlimited devices' : `${policy.maxDevices} device${policy.maxDevices === 1 ? '' : 's'}`;
  const sourceText = policy.maxDevicesSource === 'user' ? 'set for this user'
    : policy.maxDevicesSource === 'company' ? 'company setting' : 'platform default';
  const modeText = policy.limitMode === 'BLOCK_NEW' ? 'new sign-ins are blocked at the limit' : 'at the limit the user confirms which device to sign out';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={policy.maxDevices === 0 ? 'neutral' : 'cyan'}>{limitText}</Badge>
        <span className="text-[11.5px] font-medium text-text3">
          {sourceText}{policy.maxDevices > 0 ? ` · ${modeText}` : ''}
        </span>
      </div>

      {error && <ErrorLine message={error} />}

      {sessions.length === 0 ? (
        <p className="text-[12.5px] font-medium text-text3">Not signed in on any device.</p>
      ) : (
        <ul className="divide-y divide-border">
          {sessions.map((s) => (
            <DeviceRow key={s.id} s={s} busy={busy === s.id}
              onSignOut={() => run(s.id, () => sessionApi.signOutUserSession(userId, s.id))} />
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {sessions.length > 1 && (
          <Button size="sm" variant="danger" loading={busy === 'all'} disabled={busy !== null}
            onClick={() => run('all', () => sessionApi.signOutAllForUser(userId))}>
            <LogOut size={13} /> Sign out everywhere
          </Button>
        )}
        {data.events.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => setShowHistory((v) => !v)}>
            <History size={13} /> {showHistory ? 'Hide' : 'Show'} sign-in history
          </Button>
        )}
      </div>

      {canEditLimit && (
        <Field label="Device limit for this user" hint="Overrides the company and platform setting for this account only.">
          <Select
            value={data.maxDevicesOverride === null ? '' : String(data.maxDevicesOverride)}
            disabled={busy !== null}
            onChange={(e) => {
              const v = e.target.value === '' ? null : Number(e.target.value);
              run('limit', () => sessionApi.setDeviceLimit(userId, v));
            }}
          >
            <option value="">Use default</option>
            {LIMIT_OPTIONS.map((n) => (
              <option key={n} value={n}>{n === 0 ? 'Unlimited' : `${n} device${n === 1 ? '' : 's'}`}</option>
            ))}
          </Select>
        </Field>
      )}

      {showHistory && (
        <ol className={cn('space-y-2 rounded-cin-lg border border-border bg-cyan/[0.02] p-3')}>
          {data.events.map((e, i) => (
            <li key={i} className="flex items-start justify-between gap-3 text-[12px]">
              <span className="min-w-0">
                <span className={cn('font-bold', e.type === 'LOGIN_BLOCKED' || e.type === 'REUSE_DETECTED' ? 'text-rose' : 'text-text')}>
                  {describe(e)}
                </span>
                <span className="block text-[11px] font-medium text-text3">
                  {e.deviceLabel ?? 'Unknown device'}{shownIp(e.ip)}
                </span>
              </span>
              <span className="shrink-0 text-[11px] font-semibold text-text3">
                {new Date(e.createdAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
