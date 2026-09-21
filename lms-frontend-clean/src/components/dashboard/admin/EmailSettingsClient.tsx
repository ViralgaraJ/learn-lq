'use client';

import { useEffect, useRef, useState } from 'react';
import { AlarmClock, AlertOctagon, CheckCircle2, Clock, Eye, EyeOff, Mail, RotateCcw, Send, TriangleAlert } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';

import { Button, Card, Field, Input, PageHeader, Select, Textarea } from '@/components/ui';
import { ActivityLog, CompaniesOverview, RunControls, StatusStrip } from './EmailAlertsPanels';
import { emailSettingsApi, type EmailKind, type EmailSettings, type EmailSettingsInput, type EmailTemplate } from '@/lib/services';
import type { EmailLogPage, EmailOverview } from '@/lib/services/emailSettings';
import { cn } from '@/lib/utils';

interface Form {
  reminderEnabled: boolean;
  reminderDaysBefore: number;
  overdueEmployeeEnabled: boolean;
  overdueHrEnabled: boolean;
  reminder: { subject: string; body: string };
  overdue: { subject: string; body: string };
  hr: { subject: string; body: string };
}

function toForm(s: EmailSettings): Form {
  return {
    reminderEnabled: s.reminderEnabled,
    reminderDaysBefore: s.reminderDaysBefore,
    overdueEmployeeEnabled: s.overdueEmployeeEnabled,
    overdueHrEnabled: s.overdueHrEnabled,
    reminder: { subject: s.reminder.subject, body: s.reminder.body },
    overdue: { subject: s.overdue.subject, body: s.overdue.body },
    hr: { subject: s.hr.subject, body: s.hr.body },
  };
}

interface CardDef {
  kind: EmailKind;
  enabledKey: 'reminderEnabled' | 'overdueEmployeeEnabled' | 'overdueHrEnabled';
  icon: LucideIcon;
  tone: string;
  title: string;
  audience: string;
  description: (days: number) => string;
}

const CARDS: CardDef[] = [
  {
    kind: 'reminder', enabledKey: 'reminderEnabled', icon: AlarmClock, tone: 'bg-amber/10 text-amber',
    title: 'Deadline reminder', audience: 'Sent to the employee',
    description: (d) => `A heads-up ${d} day${d === 1 ? '' : 's'} before a lesson is due.`,
  },
  {
    kind: 'overdue', enabledKey: 'overdueEmployeeEnabled', icon: Clock, tone: 'bg-rose/10 text-rose',
    title: 'Overdue notice', audience: 'Sent to the employee',
    description: () => 'Sent once, when a lesson passes its deadline without being completed.',
  },
  {
    kind: 'hr', enabledKey: 'overdueHrEnabled', icon: AlertOctagon, tone: 'bg-violet/10 text-violet',
    title: 'HR overdue digest', audience: 'Sent to HR',
    description: () => 'One daily email listing employees who have newly become overdue.',
  },
];

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-6 w-11 shrink-0 rounded-full border transition-colors',
        checked ? 'border-cyan/40 bg-cyan/30' : 'border-border bg-cyan-dimmer',
      )}
    >
      <span
        className={cn(
          'absolute top-0.5 h-4.5 w-4.5 rounded-full bg-white shadow transition-all',
          checked ? 'left-[22px]' : 'left-0.5 opacity-70',
        )}
        style={{ height: 18, width: 18 }}
      />
    </button>
  );
}

interface EditorProps {
  companyId: string;
  def: CardDef;
  template: EmailTemplate;
  value: { subject: string; body: string };
  enabled: boolean;
  onEnabled: (v: boolean) => void;
  onChange: (v: { subject: string; body: string }) => void;
  daysControl?: React.ReactNode;
  days: number;
}

function TemplateCard({ companyId, def, template, value, enabled, onEnabled, onChange, daysControl, days }: EditorProps) {
  const Icon = def.icon;
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const isDefault = value.subject === template.defaultSubject && value.body === template.defaultBody;

  // Live preview: re-render (debounced) while the panel is open.
  useEffect(() => {
    if (!showPreview) return;
    let cancelled = false;
    const id = setTimeout(() => {
      emailSettingsApi
        .preview(companyId, def.kind, value.subject, value.body)
        .then((p) => { if (!cancelled) { setPreview(p); setPreviewError(null); } })
        .catch((e: unknown) => { if (!cancelled) setPreviewError(e instanceof Error ? e.message : 'Preview failed'); });
    }, 350);
    return () => { cancelled = true; clearTimeout(id); };
  }, [showPreview, companyId, def.kind, value.subject, value.body]);

  const insert = (placeholder: string) => {
    const token = `{{${placeholder}}}`;
    const el = bodyRef.current;
    if (!el) { onChange({ ...value, body: value.body + token }); return; }
    const start = el.selectionStart ?? value.body.length;
    const end = el.selectionEnd ?? start;
    const next = value.body.slice(0, start) + token + value.body.slice(end);
    onChange({ ...value, body: next });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const sendTest = async () => {
    setTesting(true);
    setTestMsg(null);
    try {
      const r = await emailSettingsApi.sendTest(companyId, def.kind, value.subject, value.body);
      setTestMsg({ ok: r.sent, text: r.message });
    } catch (e) {
      setTestMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not send test email' });
    } finally {
      setTesting(false);
    }
  };

  return (
    <Card padding="lg" className={cn(!enabled && 'opacity-80')}>
      <div className="flex items-start gap-4">
        <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-cin-lg', def.tone)}>
          <Icon size={19} strokeWidth={2.2} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="font-display text-[16px] font-extrabold text-text">{def.title}</h3>
            <span className="rounded-full border border-border px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-text3">
              {def.audience}
            </span>
          </div>
          <p className="mt-0.5 text-[12.5px] font-medium text-text2">{def.description(days)}</p>
        </div>
        <Switch checked={enabled} onChange={onEnabled} label={`${def.title} enabled`} />
      </div>

      {enabled && (
        <div className="mt-5 space-y-4 border-t border-border pt-5">
          {daysControl}

          <Field label="Subject" htmlFor={`${def.kind}-subject`}>
            <Input
              id={`${def.kind}-subject`}
              value={value.subject}
              maxLength={200}
              onChange={(e) => onChange({ ...value, subject: e.target.value })}
            />
          </Field>

          <Field label="Message" htmlFor={`${def.kind}-body`} hint="Plain text. Click a field below to insert it where your cursor is.">
            <Textarea
              id={`${def.kind}-body`}
              ref={bodyRef}
              rows={9}
              maxLength={5000}
              value={value.body}
              onChange={(e) => onChange({ ...value, body: e.target.value })}
            />
          </Field>

          <div className="flex flex-wrap gap-1.5">
            {template.placeholders.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => insert(p)}
                className="rounded-full border border-border bg-cyan-dimmer px-2.5 py-1 font-mono text-[11px] font-semibold text-text2 transition-colors hover:border-cyan/40 hover:text-cyan"
              >
                {`{{${p}}}`}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => setShowPreview((v) => !v)}>
              {showPreview ? <EyeOff size={14} /> : <Eye size={14} />} {showPreview ? 'Hide preview' : 'Preview'}
            </Button>
            <Button size="sm" variant="secondary" loading={testing} onClick={sendTest}>
              <Send size={14} /> Send test to me
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={isDefault}
              onClick={() => onChange({ subject: template.defaultSubject, body: template.defaultBody })}
            >
              <RotateCcw size={14} /> Reset to default
            </Button>
          </div>

          {testMsg && (
            <p className={cn('text-[12.5px] font-semibold', testMsg.ok ? 'text-teal' : 'text-amber')}>{testMsg.text}</p>
          )}

          {showPreview && (
            <div className="overflow-hidden rounded-cin border border-border">
              <div className="border-b border-border bg-cyan-dimmer px-4 py-2 text-[12px] font-semibold text-text2">
                <span className="text-text3">Subject: </span>{preview?.subject ?? '…'}
              </div>
              {previewError ? (
                <p className="px-4 py-6 text-[12.5px] font-semibold text-rose">{previewError}</p>
              ) : (
                <iframe
                  title={`${def.title} preview`}
                  sandbox=""
                  srcDoc={preview?.html ?? ''}
                  className="h-[340px] w-full bg-white"
                />
              )}
              <p className="border-t border-border px-4 py-2 text-[11.5px] font-medium text-text3">
                Shown with sample data (Alex, Cybersecurity Essentials…). Real emails use each employee&apos;s details.
              </p>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

type Tab = 'OVERVIEW' | 'TEMPLATES' | 'ACTIVITY';

export function EmailSettingsClient({ companies, initial, overview, initialLog }: {
  companies: { id: string; name: string }[];
  initial: EmailSettings | null;
  overview: EmailOverview;
  initialLog: EmailLogPage;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('OVERVIEW');
  const [logKey, setLogKey] = useState(0);
  const [companyId, setCompanyId] = useState<string>(initial?.companyId ?? companies[0]?.id ?? '');
  const [saved, setSaved] = useState<EmailSettings | null>(initial);
  const [form, setForm] = useState<Form | null>(initial ? toForm(initial) : null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const reqId = useRef(0);

  const switchCompany = async (id: string) => {
    if (id === companyId) return;
    if (form && saved && JSON.stringify(form) !== JSON.stringify(toForm(saved))
      && !window.confirm('You have unsaved changes for this company. Discard them?')) return;
    const req = ++reqId.current;
    setCompanyId(id);
    setLoading(true);
    setMessage(null);
    try {
      const next = await emailSettingsApi.get(id);
      if (req !== reqId.current) return;
      setSaved(next);
      setForm(toForm(next));
    } catch (e) {
      if (req === reqId.current) setMessage({ ok: false, text: e instanceof Error ? e.message : 'Could not load settings' });
    } finally {
      if (req === reqId.current) setLoading(false);
    }
  };

  if (!saved || !form) {
    return (
      <div className="space-y-6 py-1">
        <PageHeader title="Email alerts" subtitle="Automatic reminders for employees and HR." />
        <Card padding="lg">
          <p className="text-[13px] font-semibold text-text2">
            Email settings could not be loaded. Make sure you are signed in as an admin, then refresh.
          </p>
        </Card>
      </div>
    );
  }

  const dirty = JSON.stringify(form) !== JSON.stringify(toForm(saved));
  const patch = (p: Partial<Form>) => { setForm({ ...form, ...p }); setMessage(null); };

  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const input: EmailSettingsInput = { ...form };
      const next = await emailSettingsApi.update(companyId, input);
      setSaved(next);
      setForm(toForm(next));
      setMessage({ ok: true, text: 'Settings saved.' });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Could not save settings' });
    } finally {
      setSaving(false);
    }
  };

  const openCompany = (id: string) => { switchCompany(id); setTab('TEMPLATES'); };

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="Email alerts"
        subtitle="Automatic deadline reminders for employees and HR: what runs, what each email says, and what has been sent."
        actions={<RunControls deliveryEnabled={overview.deliveryEnabled} onRan={() => { setLogKey((k) => k + 1); router.refresh(); }} />}
      />

      <StatusStrip o={overview} />

      <div role="tablist" aria-label="Email alerts sections" className="flex gap-1.5">
        {([['OVERVIEW', 'Overview'], ['TEMPLATES', 'Templates & settings'], ['ACTIVITY', 'Sent emails']] as const).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              'rounded-full border px-4 py-1.5 text-[13px] font-bold transition-colors',
              tab === key ? 'border-border2 bg-cyan-dimmer text-cyan' : 'border-border text-text3 hover:border-border2 hover:text-text2',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'OVERVIEW' && <CompaniesOverview rows={overview.companies.filter((c) => c.active)} onOpen={openCompany} />}

      {tab === 'ACTIVITY' && <ActivityLog initial={initialLog} companies={companies} refreshKey={logKey} />}

      {tab === 'TEMPLATES' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[12.5px] font-medium text-text3">
              <Mail size={14} /> Emails only go to active users in the selected company. The test email goes to your own address.
            </div>
            <div className="flex items-center gap-3">
              <Select value={companyId} onChange={(e) => switchCompany(e.target.value)} className="w-52" aria-label="Company">
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
              {message && (
                <span className={cn('inline-flex items-center gap-1.5 text-[12.5px] font-semibold', message.ok ? 'text-teal' : 'text-rose')}>
                  {message.ok && <CheckCircle2 size={14} />}{message.text}
                </span>
              )}
              <Button onClick={save} loading={saving} disabled={!dirty}>Save changes</Button>
            </div>
          </div>

          <div className={cn('space-y-6 transition-opacity', loading && 'pointer-events-none opacity-50')} aria-busy={loading}>
            {CARDS.map((def) => (
              <TemplateCard
                key={`${companyId}-${def.kind}`}
                companyId={companyId}
                def={def}
                template={saved[def.kind]}
                value={form[def.kind]}
                enabled={form[def.enabledKey]}
                onEnabled={(v) => patch({ [def.enabledKey]: v } as Partial<Form>)}
                onChange={(v) => patch({ [def.kind]: v } as Partial<Form>)}
                days={form.reminderDaysBefore}
                daysControl={def.kind === 'reminder' ? (
                  <Field label="Send reminder" htmlFor="reminder-days" className="max-w-[240px]">
                    <Select
                      id="reminder-days"
                      value={String(form.reminderDaysBefore)}
                      onChange={(e) => patch({ reminderDaysBefore: Number(e.target.value) })}
                    >
                      {[1, 2, 3, 4, 5, 7, 10, 14].map((d) => (
                        <option key={d} value={d}>{d} day{d === 1 ? '' : 's'} before the deadline</option>
                      ))}
                    </Select>
                  </Field>
                ) : undefined}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
