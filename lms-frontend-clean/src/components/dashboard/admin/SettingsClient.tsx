'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle, CheckCircle2, Clapperboard, Cpu, Database, HardDrive, ListChecks, Mail, Save, ShieldCheck, Timer,
  UserPlus, XCircle,
} from 'lucide-react';

import { Button, Card, Field, Input, PageHeader, Select } from '@/components/ui';
import { SessionPolicySettings } from '@/components/dashboard/admin/SessionPolicySettings';
import { SupportContactSettingsCard } from '@/components/dashboard/admin/SupportContactSettings';
import { ApiError, settingsApi, type PlatformSettings, type PlatformSettingsInput, type SystemStatus } from '@/lib/services';
import { cn, formatDate } from '@/lib/utils';

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

function toInput(s: PlatformSettings): PlatformSettingsInput {
  return {
    defaultVideosPerRelease: s.defaultVideosPerRelease,
    defaultReleaseIntervalDays: s.defaultReleaseIntervalDays,
    defaultPassingScorePct: s.defaultPassingScorePct,
    completionThresholdPct: s.completionThresholdPct,
    selfRegistrationEnabled: s.selfRegistrationEnabled,
    // The API leaves out nulls, so "no limit" arrives as a missing field.
    employeeRewatchLimit: s.employeeRewatchLimit ?? null,
    hrRewatchLimit: s.hrRewatchLimit ?? null,
  };
}

const RANGES: Record<keyof Omit<PlatformSettingsInput, 'selfRegistrationEnabled' | RewatchKey>, [number, number, string]> = {
  defaultVideosPerRelease: [1, 10, 'Videos per release must be 1 to 10'],
  defaultReleaseIntervalDays: [1, 60, 'Release interval must be 1 to 60 days'],
  defaultPassingScorePct: [1, 100, 'Pass mark must be 1 to 100'],
  completionThresholdPct: [50, 100, 'Completion threshold must be 50 to 100'],
};

type RewatchKey = 'employeeRewatchLimit' | 'hrRewatchLimit';
const REWATCH_MAX = 50;

/** A rewatch limit: null (no limit), or 0 to REWATCH_MAX times. NaN while the box is empty. */
function rewatchError(v: number | null): string | undefined {
  if (v === null) return undefined;
  return Number.isInteger(v) && v >= 0 && v <= REWATCH_MAX ? undefined : `Enter 0 to ${REWATCH_MAX}`;
}

function RewatchLimitRow({ title, value, onChange, describe }: {
  title: string;
  value: number | null;
  onChange: (v: number | null) => void;
  describe: (v: number | null) => string;
}) {
  const error = rewatchError(value);
  return (
    <div className="space-y-3 rounded-cin-lg border border-border px-4 py-3.5">
      <div>
        <div className="text-[13.5px] font-bold text-text">{title}</div>
        <p className="mt-0.5 text-[12.5px] font-medium leading-relaxed text-text3">{describe(value)}</p>
      </div>
      <div className="flex flex-wrap items-start gap-3">
        <Field label="Rewatching" className="w-[200px]">
          <Select aria-label={`${title}: limit`} value={value === null ? 'none' : 'limit'}
            onChange={(e) => onChange(e.target.value === 'none' ? null : 1)}>
            <option value="none">No limit</option>
            <option value="limit">Limited</option>
          </Select>
        </Field>
        {value !== null && (
          <Field label="Times allowed" hint="0 = can't watch again" error={error} className="w-[200px]">
            <Input type="number" min={0} max={REWATCH_MAX} invalid={!!error} aria-label={`${title}: times allowed`}
              value={Number.isNaN(value) ? '' : value}
              onChange={(e) => onChange(e.target.value === '' ? NaN : parseInt(e.target.value, 10))} />
          </Field>
        )}
      </div>
    </div>
  );
}

const times = (n: number) => `${n} ${n === 1 ? 'time' : 'times'}`;

function Switch({ checked, onChange, label, disabled }: {
  checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn('relative h-6 w-11 shrink-0 rounded-full border transition-colors', checked ? 'border-cyan/40 bg-cyan/30' : 'border-border bg-cyan-dimmer')}
    >
      <span className={cn('absolute top-0.5 rounded-full bg-white shadow transition-all', checked ? 'left-[22px]' : 'left-0.5 opacity-70')} style={{ height: 18, width: 18 }} />
    </button>
  );
}

function SectionCard({ icon: Icon, tone, title, subtitle, children }: {
  icon: typeof Clapperboard; tone: string; title: string; subtitle: string; children: React.ReactNode;
}) {
  return (
    <Card padding="lg" className="space-y-5">
      <div className="flex items-start gap-3.5">
        <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-cin-lg', tone)}><Icon size={18} strokeWidth={2.2} /></span>
        <div>
          <h2 className="font-display text-[16px] font-extrabold text-text">{title}</h2>
          <p className="mt-0.5 text-[12.5px] font-medium text-text2">{subtitle}</p>
        </div>
      </div>
      {children}
    </Card>
  );
}

function uptime(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

function StatusRow({ ok, label, detail, warn }: { ok: boolean; label: string; detail: string; warn?: boolean }) {
  const Icon = ok ? CheckCircle2 : XCircle;
  return (
    <li className="flex items-center gap-3 py-3">
      <Icon size={17} className={ok ? 'text-teal' : warn ? 'text-amber' : 'text-rose'} />
      <span className="flex-1 text-[13.5px] font-bold text-text">{label}</span>
      <span className="text-[12.5px] font-semibold text-text3">{detail}</span>
    </li>
  );
}

export function SettingsClient({ initial, system }: { initial: PlatformSettings; system: SystemStatus }) {
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [form, setForm] = useState<PlatformSettingsInput>(toInput(initial));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const errors = (Object.keys(RANGES) as (keyof typeof RANGES)[]).reduce<Partial<Record<keyof typeof RANGES, string>>>((acc, k) => {
    const [min, max, msg] = RANGES[k];
    const v = form[k];
    if (!Number.isInteger(v) || v < min || v > max) acc[k] = msg;
    return acc;
  }, {});
  const invalid = Object.keys(errors).length > 0
    || !!rewatchError(form.employeeRewatchLimit) || !!rewatchError(form.hrRewatchLimit);
  const setRewatch = (k: RewatchKey) => (v: number | null) => { setForm({ ...form, [k]: v }); setMessage(null); };
  const dirty = JSON.stringify(form) !== JSON.stringify(toInput(saved));

  // Leaving with unsaved numbers would silently drop them.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // The registration switch applies at once, like any on/off switch: nothing else on the
  // page has to be saved with it, and the sign-up page opens or closes straight away.
  const [regSaving, setRegSaving] = useState(false);
  const [regMessage, setRegMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const toggleRegistration = async (on: boolean) => {
    setRegSaving(true);
    setRegMessage(null);
    try {
      const next = await settingsApi.update({ ...toInput(saved), selfRegistrationEnabled: on });
      setSaved(next);
      setForm((f) => ({ ...f, selfRegistrationEnabled: next.selfRegistrationEnabled }));
      setRegMessage({ ok: true, text: next.selfRegistrationEnabled ? 'Saved. The sign-up page is open.' : 'Saved. The sign-up page is closed.' });
      router.refresh();
    } catch (e) {
      setRegMessage({ ok: false, text: e instanceof ApiError || e instanceof Error ? e.message : 'Could not change registration' });
    } finally {
      setRegSaving(false);
    }
  };

  const num = (k: keyof typeof RANGES) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setForm({ ...form, [k]: raw === '' ? NaN : parseInt(raw, 10) });
    setMessage(null);
  };

  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      // The registration switch saves on its own; keep its saved value here.
      const next = await settingsApi.update({ ...form, selfRegistrationEnabled: saved.selfRegistrationEnabled });
      setSaved(next);
      setForm(toInput(next));
      setMessage({ ok: true, text: 'Settings saved.' });
      router.refresh();
    } catch (e) {
      setMessage({ ok: false, text: e instanceof ApiError || e instanceof Error ? e.message : 'Could not save settings' });
    } finally {
      setSaving(false);
    }
  };

  const v = form.defaultVideosPerRelease;
  const d = form.defaultReleaseIntervalDays;

  return (
    <div className="max-w-4xl space-y-6 py-1">
      <PageHeader
        title="Settings"
        subtitle="Platform-wide defaults and rules. Changes apply immediately and are stored in the database."
        actions={
          <div className="flex items-center gap-3">
            {message && (
              <span className={cn('inline-flex items-center gap-1.5 text-[12.5px] font-semibold', message.ok ? 'text-teal' : 'text-rose')}>
                {message.ok ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}{message.text}
              </span>
            )}
            <Button onClick={save} loading={saving} disabled={!dirty || invalid || saving}><Save size={14} /> Save settings</Button>
          </div>
        }
      />

      <SectionCard icon={Clapperboard} tone="bg-cyan/10 text-cyan" title="New series defaults"
        subtitle="Pre-filled when you create a series. Each series can still override them.">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Videos per release" hint="How many lessons unlock at once" error={errors.defaultVideosPerRelease}>
            <Input type="number" min={1} max={10} invalid={!!errors.defaultVideosPerRelease}
              value={Number.isNaN(v) ? '' : v} onChange={num('defaultVideosPerRelease')} />
          </Field>
          <Field label="Release interval (days)" hint="Days between releases inside a series" error={errors.defaultReleaseIntervalDays}>
            <Input type="number" min={1} max={60} invalid={!!errors.defaultReleaseIntervalDays}
              value={Number.isNaN(d) ? '' : d} onChange={num('defaultReleaseIntervalDays')} />
          </Field>
        </div>
        {!errors.defaultVideosPerRelease && !errors.defaultReleaseIntervalDays && (
          <div className="rounded-cin border border-border bg-cyan-dimmer p-4 text-[12.5px] font-semibold leading-relaxed text-text2">
            New series release <strong className="text-cyan">{plural(v, 'lesson')}</strong> every <strong className="text-cyan">{plural(d, 'day')}</strong>,
            counted from the day the series opens for each employee. The deadline of each batch is the unlock date of the next one.
            An employee’s first series opens on their start date (set by HR); each later series opens as soon as they finish the one before it.
          </div>
        )}
      </SectionCard>

      <SectionCard icon={ListChecks} tone="bg-amber/10 text-amber" title="Quiz defaults"
        subtitle="Pre-filled when you create a quiz. Every quiz can set its own pass mark.">
        <Field label="Default pass mark (%)" hint="Score at or above this passes" error={errors.defaultPassingScorePct} className="max-w-[260px]">
          <Input type="number" min={1} max={100} invalid={!!errors.defaultPassingScorePct}
            value={Number.isNaN(form.defaultPassingScorePct) ? '' : form.defaultPassingScorePct} onChange={num('defaultPassingScorePct')} />
        </Field>
      </SectionCard>

      <SectionCard icon={Timer} tone="bg-teal/10 text-teal" title="Lesson completion"
        subtitle="When a video counts as watched. Applies to every employee straight away.">
        <Field label="Completion threshold (%)" hint="Share of the video that must be watched" error={errors.completionThresholdPct} className="max-w-[260px]">
          <Input type="number" min={50} max={100} invalid={!!errors.completionThresholdPct}
            value={Number.isNaN(form.completionThresholdPct) ? '' : form.completionThresholdPct} onChange={num('completionThresholdPct')} />
        </Field>
        <p className="text-[12.5px] font-medium leading-relaxed text-text3">
          Lessons already completed stay completed. Lowering this only makes future completions easier; raising it doesn’t undo anyone’s progress.
        </p>
        <RewatchLimitRow
          title="Employees rewatching finished lessons"
          value={form.employeeRewatchLimit}
          onChange={setRewatch('employeeRewatchLimit')}
          describe={(v) => v === null || Number.isNaN(v)
            ? 'Employees can watch a lesson again as often as they like once they’ve finished it (video watched, quiz passed).'
            : v === 0
              ? 'A lesson closes once the employee has watched its video and passed its quiz. Until the quiz is passed, the video stays open to study from.'
              : `Once finished, each lesson can be watched again ${times(v)}. Employees choose “Watch again”, which uses one; coming back to it soon after doesn’t use another.`}
        />
        <RewatchLimitRow
          title="HR rewatching lessons"
          value={form.hrRewatchLimit}
          onChange={setRewatch('hrRewatchLimit')}
          describe={(v) => v === null || Number.isNaN(v)
            ? 'HR can watch a lesson again as often as they like. Admins can always watch every lesson.'
            : v === 0
              ? 'Once HR has watched a lesson to the completion threshold, they can’t open it again. Admins can always watch every lesson.'
              : `After watching a lesson to the completion threshold, HR can watch it again ${times(v)}. Admins can always watch every lesson.`}
        />
      </SectionCard>

      <SectionCard icon={UserPlus} tone="bg-violet/10 text-violet" title="Registration"
        subtitle="Whether people can request access themselves from the sign-up page.">
        <div className="flex items-start gap-4 rounded-cin-lg border border-border px-4 py-3.5">
          <div className="min-w-0 flex-1">
            <div className="text-[13.5px] font-bold text-text">Allow self-registration</div>
            <p className="mt-0.5 text-[12.5px] font-medium leading-relaxed text-text3">
              {saved.selfRegistrationEnabled
                ? 'Anyone can request access with their email address. HR or an admin still has to approve each request.'
                : 'The sign-up page is closed. New accounts can only be created by invitation, CSV import or an administrator.'}
            </p>
          </div>
          <Switch checked={saved.selfRegistrationEnabled} onChange={toggleRegistration} disabled={regSaving} label="Allow self-registration" />
        </div>
        {regMessage && (
          <p role="status" className={cn('inline-flex items-center gap-1.5 text-[12.5px] font-semibold', regMessage.ok ? 'text-teal' : 'text-rose')}>
            {regMessage.ok ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}{regMessage.text}
          </p>
        )}
      </SectionCard>

      <SupportContactSettingsCard />

      <SessionPolicySettings />

      <SectionCard icon={Cpu} tone="bg-rose/10 text-rose" title="System status"
        subtitle="Live health of the services behind the platform (read-only).">
        <ul className="divide-y divide-border">
          <StatusRow ok={system.database} label="Database" detail={system.database ? 'Connected' : 'Unreachable'} />
          <StatusRow ok={system.storage} label="Video storage" detail={system.storage ? 'Object storage ready' : 'Not configured'} />
          <StatusRow ok={system.emailDelivery} warn label="Email delivery" detail={system.emailDelivery ? 'SMTP configured' : 'SMTP not configured'} />
          <StatusRow ok={system.deadlineJob} warn label="Daily deadline emails" detail={system.deadlineJob ? `Scheduled (${system.timezone})` : 'Off. Turn it on in Email alerts'} />
        </ul>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['Companies', system.companies, Database],
            ['Users', system.users, ShieldCheck],
            ['Series', system.courses, HardDrive],
            ['Uptime', uptime(system.uptimeSeconds), Timer],
          ].map(([label, value, Icon]) => {
            const I = Icon as typeof Database;
            return (
              <div key={label as string} className="rounded-cin border border-border bg-cyan-dimmer px-3.5 py-3">
                <div className="mb-1 flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-wider text-text3"><I size={12} />{label as string}</div>
                <div className="text-[15px] font-extrabold tabular-nums text-text">{value as string | number}</div>
              </div>
            );
          })}
        </div>
        <p className="flex items-center gap-2 text-[12px] font-medium text-text3">
          <Mail size={13} /> Manage automatic emails on the <Link href="/dashboard/admin/email-settings" className="font-bold text-cyan hover:underline">Email alerts</Link> page.
          Java {system.javaVersion}.
        </p>
      </SectionCard>

      <p className="text-[12px] font-semibold text-text3">
        Last changed {formatDate(saved.updatedAt)}{saved.updatedByName ? ` by ${saved.updatedByName}` : ''}.
      </p>
    </div>
  );
}
