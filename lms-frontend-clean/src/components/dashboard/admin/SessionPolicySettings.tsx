'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, MonitorSmartphone, Save } from 'lucide-react';

import { Button, Card, Field, Input, Select } from '@/components/ui';
import {
  sessionApi, type CompanySessionPolicy, type PlatformSessionPolicy, type SessionLimitMode,
} from '@/lib/services';
import { cn } from '@/lib/utils';

const DEVICE_OPTIONS = [0, 1, 2, 3, 4, 5, 10];

function devicesLabel(n: number): string {
  return n === 0 ? 'Unlimited' : `${n} device${n === 1 ? '' : 's'}`;
}

const MODE_TEXT: Record<SessionLimitMode, { label: string; help: string }> = {
  SIGN_OUT_OLDEST: {
    label: 'Sign out the oldest device',
    help: 'The sign-in page shows the devices already signed in, with the least recently used selected; the user confirms (or picks another) and that device is signed out. Fewer support calls.',
  },
  BLOCK_NEW: {
    label: 'Block the new sign-in',
    help: 'The new sign-in is refused. The user can only see where they are signed in; a device must be signed out on that device itself, or by an admin or HR. Strictest.',
  },
};

function Status({ message }: { message: { ok: boolean; text: string } | null }) {
  if (!message) return null;
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-[12.5px] font-semibold', message.ok ? 'text-teal' : 'text-rose')}>
      {message.ok ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}{message.text}
    </span>
  );
}

/** Admin → Settings: the platform-wide device policy. */
export function SessionPolicySettings() {
  const [saved, setSaved] = useState<PlatformSessionPolicy | null>(null);
  const [form, setForm] = useState<PlatformSessionPolicy | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    sessionApi.platformPolicy()
      .then((p) => { setSaved(p); setForm(p); })
      .catch(() => setMessage({ ok: false, text: 'Could not load the device policy.' }));
  }, []);

  const set = <K extends keyof PlatformSessionPolicy>(k: K, v: PlatformSessionPolicy[K]) => {
    setForm((f) => (f ? { ...f, [k]: v } : f));
    setMessage(null);
  };

  const lifetimeDays = form ? form.lifetimeHours / 24 : 0;
  const lifetimeOk = !!form && Number.isInteger(form.lifetimeHours) && form.lifetimeHours >= 1 && form.lifetimeHours <= 8760;
  const dirty = !!form && JSON.stringify(form) !== JSON.stringify(saved);

  const save = async () => {
    if (!form) return;
    setSaving(true);
    setMessage(null);
    try {
      const next = await sessionApi.updatePlatformPolicy(form);
      setSaved(next);
      setForm(next);
      setMessage({ ok: true, text: 'Device policy saved. It applies from the next sign-in.' });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Could not save the device policy.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card padding="lg" className="space-y-5">
      <div className="flex items-start gap-3.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-cin-lg bg-cyan/10 text-cyan">
          <MonitorSmartphone size={18} strokeWidth={2.2} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[16px] font-extrabold text-text">Login &amp; devices</h2>
          <p className="mt-0.5 text-[12.5px] font-medium text-text2">
            How many devices one account may be signed in on at once. Companies and individual users can override this.
          </p>
        </div>
      </div>

      {!form ? (
        message ? <Status message={message} /> : <div className="h-24 animate-pulse rounded-cin bg-cyan/[0.06]" />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {([
              ['employeeMaxDevices', 'Employees'],
              ['hrMaxDevices', 'HR'],
              ['adminMaxDevices', 'Admins'],
            ] as const).map(([k, label]) => (
              <Field key={k} label={`${label}: max devices`}>
                <Select value={String(form[k])} onChange={(e) => set(k, Number(e.target.value))}>
                  {DEVICE_OPTIONS.map((n) => <option key={n} value={n}>{devicesLabel(n)}</option>)}
                </Select>
              </Field>
            ))}
          </div>

          <Field label="When the limit is reached" hint={MODE_TEXT[form.limitMode].help}>
            <Select value={form.limitMode} onChange={(e) => set('limitMode', e.target.value as SessionLimitMode)}>
              {(Object.keys(MODE_TEXT) as SessionLimitMode[]).map((m) => <option key={m} value={m}>{MODE_TEXT[m].label}</option>)}
            </Select>
          </Field>

          <Field
            label="Sign-in lasts (days)"
            hint="After this, the user must sign in again even if they stay active. Applies to new sign-ins."
            error={lifetimeOk ? undefined : 'Enter 1 to 365 days'}
            className="max-w-[260px]"
          >
            <Input
              type="number" min={1} max={365} invalid={!lifetimeOk}
              value={Number.isNaN(lifetimeDays) ? '' : Math.round(lifetimeDays * 100) / 100}
              onChange={(e) => set('lifetimeHours', e.target.value === '' ? NaN : Math.round(parseFloat(e.target.value) * 24))}
            />
          </Field>

          <div className="flex flex-wrap items-center justify-end gap-3">
            <Status message={message} />
            <Button onClick={save} loading={saving} disabled={!dirty || !lifetimeOk || saving}>
              <Save size={14} /> Save device policy
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}

/** Admin → Companies drawer: one company's overrides of the device policy. */
export function CompanySessionPolicyEditor({ companyId }: { companyId: string }) {
  const [platform, setPlatform] = useState<PlatformSessionPolicy | null>(null);
  const [saved, setSaved] = useState<CompanySessionPolicy | null>(null);
  const [form, setForm] = useState<CompanySessionPolicy | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setForm(null);
    sessionApi.companyPolicy(companyId)
      .then((r) => { setPlatform(r.platform); setSaved(r.overrides); setForm(r.overrides); })
      .catch(() => setMessage({ ok: false, text: 'Could not load this company’s device policy.' }));
  }, [companyId]);

  if (!form || !platform) {
    return message ? <Status message={message} /> : <div className="h-16 animate-pulse rounded-cin bg-cyan/[0.06]" />;
  }

  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const r = await sessionApi.updateCompanyPolicy(companyId, form);
      setSaved(r.overrides);
      setForm(r.overrides);
      setMessage({ ok: true, text: 'Saved.' });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Could not save.' });
    } finally {
      setSaving(false);
    }
  };

  const deviceSelect = (k: 'employeeMaxDevices' | 'hrMaxDevices', label: string, platformValue: number) => (
    <Field label={label}>
      <Select
        value={form[k] === null ? '' : String(form[k])}
        onChange={(e) => { setForm({ ...form, [k]: e.target.value === '' ? null : Number(e.target.value) }); setMessage(null); }}
      >
        <option value="">Platform default ({devicesLabel(platformValue)})</option>
        {DEVICE_OPTIONS.map((n) => <option key={n} value={n}>{devicesLabel(n)}</option>)}
      </Select>
    </Field>
  );

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {deviceSelect('employeeMaxDevices', 'Employees: max devices', platform.employeeMaxDevices)}
        {deviceSelect('hrMaxDevices', 'HR: max devices', platform.hrMaxDevices)}
      </div>
      <Field label="When the limit is reached">
        <Select
          value={form.limitMode ?? ''}
          onChange={(e) => { setForm({ ...form, limitMode: (e.target.value || null) as SessionLimitMode | null }); setMessage(null); }}
        >
          <option value="">Platform default ({MODE_TEXT[platform.limitMode].label.toLowerCase()})</option>
          {(Object.keys(MODE_TEXT) as SessionLimitMode[]).map((m) => <option key={m} value={m}>{MODE_TEXT[m].label}</option>)}
        </Select>
      </Field>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <Status message={message} />
        <Button size="sm" onClick={save} loading={saving} disabled={!dirty || saving}>
          <Save size={13} /> Save device policy
        </Button>
      </div>
    </div>
  );
}
