'use client';

import { useEffect, useState } from 'react';
import {
  AlarmClock, AlertOctagon, AlertTriangle, CalendarClock, CheckCircle2, ChevronLeft, ChevronRight, Clock, Mail, Play,
  Power, Send, ShieldCheck,
} from 'lucide-react';

import { Badge, Button, Card, IconButton, Select, StatCard, type BadgeTone } from '@/components/ui';
import {
  emailSettingsApi, type CompanyEmailRow, type EmailLogPage, type EmailOverview, type LogType, type RunSummary,
} from '@/lib/services/emailSettings';
import { cn, formatDate } from '@/lib/utils';

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export const TYPE_LABEL: Record<LogType, string> = { REMINDER: 'Reminder', OVERDUE_EMPLOYEE: 'Overdue notice', OVERDUE_HR: 'HR digest' };
const TYPE_TONE: Record<LogType, BadgeTone> = { REMINDER: 'amber', OVERDUE_EMPLOYEE: 'rose', OVERDUE_HR: 'violet' };

function when(iso?: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// ─── Status strip ────────────────────────────────────────────────────────────

export function StatusStrip({ o }: { o: EmailOverview }) {
  return (
    <>
      {!o.schedulerEnabled && (
        <div role="status" className="flex items-start gap-3 rounded-cin border border-amber/30 bg-amber/[0.06] px-4 py-3 text-[13px] font-semibold text-amber">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>
            Automatic sending is <strong>off</strong> on this server (<code className="font-mono text-[12px]">DEADLINE_EMAILS_ENABLED=false</code>),
            so no email goes out on its own. The settings below only take effect when the daily job is enabled, or when you use “Send now”.
          </span>
        </div>
      )}
      {!o.deliveryEnabled && (
        <div role="status" className="flex items-start gap-3 rounded-cin border border-amber/30 bg-amber/[0.06] px-4 py-3 text-[13px] font-semibold text-amber">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>Email delivery (SMTP) isn’t configured on this server, so nothing can be sent yet.</span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={Power} tone={o.schedulerEnabled ? 'teal' : 'amber'} value={o.schedulerEnabled ? 'On' : 'Off'} label="Daily job"
          hint={o.schedulerEnabled && o.nextRunAt ? `Next run ${when(o.nextRunAt)} (${o.timezone})` : 'Not scheduled'} />
        <StatCard icon={ShieldCheck} tone={o.deliveryEnabled ? 'teal' : 'rose'} value={o.deliveryEnabled ? 'Ready' : 'Off'} label="Email delivery"
          hint={o.deliveryEnabled ? 'SMTP configured' : 'SMTP not configured'} />
        <StatCard icon={Send} tone="cyan" value={o.sentToday} label="Sent today" hint={`${o.sent7d} in 7 days · ${o.sent30d} in 30 days`} />
        <StatCard icon={Mail} tone="violet" value={o.sent30d} label="Last 30 days"
          hint={`${o.reminders30d} reminders · ${o.overdue30d} overdue · ${o.digests30d} HR digests`} />
      </div>
    </>
  );
}

// ─── Run controls ────────────────────────────────────────────────────────────

export function RunControls({ deliveryEnabled, onRan }: { deliveryEnabled: boolean; onRan: () => void }) {
  const [busy, setBusy] = useState<'preview' | 'send' | null>(null);
  const [result, setResult] = useState<RunSummary | null>(null);
  const [previewed, setPreviewed] = useState<RunSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const total = (r: RunSummary) => r.reminders + r.overdueEmployee + r.hrDigests;

  const preview = async () => {
    setBusy('preview');
    setError(null);
    try {
      const r = await emailSettingsApi.run(true);
      setPreviewed(r);
      setResult(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not preview the run');
    } finally {
      setBusy(null);
    }
  };

  const send = async () => {
    if (!previewed) return;
    if (!window.confirm(`Send ${plural(total(previewed), 'email')} now? They go to real employees and HR through the server’s mail account.`)) return;
    setBusy('send');
    setError(null);
    try {
      const r = await emailSettingsApi.run(false);
      setResult(r);
      setPreviewed(null);
      onRan();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The run failed');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex gap-2">
        <Button variant="secondary" loading={busy === 'preview'} disabled={busy !== null} onClick={preview}>
          <Play size={15} /> Preview today’s run
        </Button>
        <Button loading={busy === 'send'} disabled={busy !== null || !previewed || total(previewed) === 0 || !deliveryEnabled}
          onClick={send} title={!previewed ? 'Preview the run first' : undefined}>
          <Send size={15} /> Send now
        </Button>
      </div>
      {error && <p role="alert" className="text-[12.5px] font-semibold text-rose">{error}</p>}
      {result && (
        <p className={cn('max-w-[480px] text-right text-[12.5px] font-semibold', result.failed ? 'text-amber' : 'text-teal')}>
          {result.dryRun ? 'Would send' : 'Sent'}: {plural(result.reminders, 'reminder')}, {plural(result.overdueEmployee, 'overdue notice')},
          {' '}{plural(result.hrDigests, 'HR digest')} ({result.hrItems} employees listed)
          {result.skippedDuplicates > 0 && ` · ${result.skippedDuplicates} already sent`}
          {result.failed > 0 && ` · ${result.failed} failed`}.
        </p>
      )}
    </div>
  );
}

// ─── Companies overview ──────────────────────────────────────────────────────

function Flag({ on, label }: { on: boolean; label: string }) {
  return (
    <span className={cn(
      'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold',
      on ? 'border-teal/30 bg-teal/10 text-teal' : 'border-border text-text3',
    )}>
      {on ? <CheckCircle2 size={11} /> : <Power size={11} />} {label}
    </span>
  );
}

export function CompaniesOverview({ rows, onOpen }: { rows: CompanyEmailRow[]; onOpen: (companyId: string) => void }) {
  return (
    <Card padding="none" className="overflow-hidden">
      <div className="border-b border-border px-5 py-4">
        <h3 className="font-display text-[15px] font-extrabold text-text">Automation by company</h3>
        <p className="mt-0.5 text-[12px] font-medium text-text3">Which emails are on for each company and how many went out. Select one to edit its wording.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] border-collapse">
          <thead>
            <tr className="border-b border-border bg-cyan/[0.02]">
              {[['Company', ''], ['Emails enabled', ''], ['Reminder timing', ''], ['Wording', ''], ['Sent 7d', 'text-right'], ['Sent 30d', 'text-right'], ['Last sent', ''], ['', '']].map(([h, a], i) => (
                <th key={i} className={cn('px-5 py-3 text-left text-[11px] font-extrabold uppercase tracking-wider text-text3', a)}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.companyId} tabIndex={0} onClick={() => onOpen(c.companyId)} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(c.companyId); }}
                className={cn('cursor-pointer border-b border-border transition-colors last:border-0 hover:bg-cyan-dimmer focus-visible:bg-cyan-dimmer focus-visible:outline-none', !c.active && 'opacity-60')}>
                <td className="px-5 py-3.5">
                  <div className="text-[13.5px] font-bold text-text">{c.companyName}</div>
                  {!c.active && <Badge tone="neutral">Inactive</Badge>}
                </td>
                <td className="px-5 py-3.5">
                  <div className="flex flex-wrap gap-1.5">
                    <Flag on={c.reminderEnabled} label="Reminder" />
                    <Flag on={c.overdueEmployeeEnabled} label="Overdue" />
                    <Flag on={c.overdueHrEnabled} label="HR digest" />
                  </div>
                </td>
                <td className="px-5 py-3.5 text-[12.5px] font-semibold text-text2">
                  {c.reminderEnabled ? `${plural(c.reminderDaysBefore, 'day')} before` : '—'}
                </td>
                <td className="px-5 py-3.5">{c.customized ? <Badge tone="cyan">Custom</Badge> : <span className="text-[12px] font-semibold text-text3">Default</span>}</td>
                <td className="px-5 py-3.5 text-right text-[13px] font-bold tabular-nums text-text">{c.sent7d}</td>
                <td className="px-5 py-3.5 text-right text-[13px] font-bold tabular-nums text-text">{c.sent30d}</td>
                <td className="px-5 py-3.5 text-[12.5px] font-semibold text-text3">{when(c.lastSentAt)}</td>
                <td className="px-5 py-3.5 text-right text-text3"><ChevronRight size={16} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

// ─── Activity log ────────────────────────────────────────────────────────────

const TYPE_ICON = { REMINDER: AlarmClock, OVERDUE_EMPLOYEE: Clock, OVERDUE_HR: AlertOctagon } as const;

export function ActivityLog({ initial, companies, refreshKey }: {
  initial: EmailLogPage;
  companies: { id: string; name: string }[];
  refreshKey: number;
}) {
  const [data, setData] = useState(initial);
  const [company, setCompany] = useState('');
  const [type, setType] = useState<LogType | ''>('');
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Skip the first paint (server-provided) unless something changed.
    if (company === '' && type === '' && page === 0 && refreshKey === 0) return;
    let active = true;
    setLoading(true);
    setError(null);
    emailSettingsApi.log({ companyId: company || undefined, type: type || undefined, page })
      .then((d) => { if (active) setData(d); })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'Could not load the log'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [company, type, page, refreshKey]);

  const pages = Math.max(1, Math.ceil(data.total / data.size));

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-border px-5 py-4 lg:flex-row lg:flex-wrap lg:items-center">
        <div className="flex-1">
          <h3 className="font-display text-[15px] font-extrabold text-text">Sent emails</h3>
          <p className="mt-0.5 text-[12px] font-medium text-text3">Every automatic email is recorded here, one per employee, lesson and deadline.</p>
        </div>
        <Select value={company} onChange={(e) => { setCompany(e.target.value); setPage(0); }} className="lg:w-48" aria-label="Filter by company">
          <option value="">All companies</option>
          {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <Select value={type} onChange={(e) => { setType(e.target.value as LogType | ''); setPage(0); }} className="lg:w-44" aria-label="Filter by type">
          <option value="">All types</option>
          {(Object.keys(TYPE_LABEL) as LogType[]).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
        </Select>
      </div>

      {error && <p role="alert" className="border-b border-border px-5 py-3 text-[13px] font-semibold text-rose">{error}</p>}

      <div className={cn('overflow-x-auto transition-opacity', loading && 'opacity-60')} aria-busy={loading}>
        <table className="w-full min-w-[900px] border-collapse">
          <thead>
            <tr className="border-b border-border bg-cyan/[0.02]">
              {['Type', 'Employee', 'Sent to', 'Lesson', 'Deadline', 'Company', 'Sent'].map((h) => (
                <th key={h} className="px-5 py-3 text-left text-[11px] font-extrabold uppercase tracking-wider text-text3">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.items.length === 0 ? (
              <tr><td colSpan={7} className="px-5 py-14 text-center">
                <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-cin border border-border bg-cyan-dimmer text-text3"><CalendarClock size={22} /></span>
                <p className="font-display text-[15px] font-extrabold text-text">No emails sent yet</p>
                <p className="mt-1 text-[12.5px] font-medium text-text3">They appear here once the daily job or “Send now” runs.</p>
              </td></tr>
            ) : data.items.map((r) => {
              const Icon = TYPE_ICON[r.type];
              return (
                <tr key={r.id} className="border-b border-border last:border-0">
                  <td className="px-5 py-3.5"><Badge tone={TYPE_TONE[r.type]}><Icon size={11} /> {TYPE_LABEL[r.type]}</Badge></td>
                  <td className="px-5 py-3.5 text-[13.5px] font-bold text-text">{r.employeeName}</td>
                  <td className="px-5 py-3.5 text-[12.5px] font-semibold text-text2">{r.recipient}</td>
                  <td className="px-5 py-3.5">
                    <div className="max-w-[240px] truncate text-[13px] font-semibold text-text2">{r.courseTitle}</div>
                    <div className="text-[11.5px] font-semibold text-text3">Lesson {r.sectionPosition}</div>
                  </td>
                  <td className="px-5 py-3.5 text-[12.5px] font-semibold text-text3">{formatDate(r.deadline)}</td>
                  <td className="px-5 py-3.5 text-[12.5px] font-semibold text-text3">{r.companyName}</td>
                  <td className="px-5 py-3.5 text-[12.5px] font-semibold text-text3">{when(r.sentAt)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {data.total > 0 && (
        <div className="flex items-center justify-between border-t border-border px-5 py-3">
          <p className="text-[12px] font-bold text-text3">
            Showing {data.page * data.size + 1}–{Math.min((data.page + 1) * data.size, data.total)} of {data.total}
          </p>
          {pages > 1 && (
            <div className="flex items-center gap-1.5">
              <IconButton aria-label="Previous page" className="h-8 w-8" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft size={15} /></IconButton>
              <span className="px-2 text-[12px] font-bold text-text2">{page + 1} / {pages}</span>
              <IconButton aria-label="Next page" className="h-8 w-8" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}><ChevronRight size={15} /></IconButton>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
