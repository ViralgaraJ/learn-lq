'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AlarmClock, AlertCircle, CheckCircle2, Clock, Globe, Mail, Megaphone, Search, Send } from 'lucide-react';

import { Badge, Button, Card, Drawer, Field, Input, PageHeader, Select, StatCard, Textarea } from '@/components/ui';
import { Pager, SentAnnouncements } from '@/components/dashboard/shared/SentAnnouncements';
import { AUDIENCE_LABEL, overdueLessonCount, relativeFromDate, type Audience, type Broadcast, type DeadlineAlert } from '@/data/notifications';
import { ApiError, notificationApi } from '@/lib/services';
import { cn } from '@/lib/utils';

interface CompanyLite { id: string; name: string; active: boolean }

const AUDIENCES: Audience[] = ['all', 'employees', 'hr', 'admins'];
const PAGE_SIZE = 10;
const TITLE_MAX = 120;
const MESSAGE_MAX = 2000;
const EMAIL_MAX = 200;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

type Tab = 'BROADCASTS' | 'ALERTS';

export function AdminNotificationsClient({ broadcasts, alerts, companies }: {
  broadcasts: Broadcast[];
  alerts: DeadlineAlert[];
  companies: CompanyLite[];
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [tab, setTab] = useState<Tab>('BROADCASTS');
  const [composeOpen, setComposeOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const overdue = overdueLessonCount(alerts);
  const dueSoon = alerts.filter((a) => a.type === 'due-soon').length;
  const global = broadcasts.filter((b) => !b.companyId).length;

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="Notifications"
        subtitle="Send announcements to employees, HR and admins, and keep an eye on deadline alerts across companies."
        actions={
          <Button size="lg" onClick={() => setComposeOpen(true)}><Megaphone size={16} /> New announcement</Button>
        }
      />

      {notice && (
        <div role="status" className="flex items-center gap-3 rounded-cin-lg border border-teal/30 bg-teal/10 px-4 py-3 text-sm font-semibold text-teal">
          <CheckCircle2 size={16} className="shrink-0" />
          <p className="flex-1">{notice}</p>
          <button onClick={() => setNotice(null)} className="text-teal/70 hover:text-teal" aria-label="Dismiss">✕</button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={Megaphone} tone="cyan" value={broadcasts.length} label="Announcements sent"
          hint={broadcasts[0] ? `Last ${relativeFromDate(broadcasts[0].sentAt)}` : 'Nothing sent yet'} />
        <StatCard icon={Globe} tone="violet" value={global} label="Platform-wide"
          hint={`${broadcasts.length - global} company-specific`} />
        <StatCard icon={Clock} tone="rose" value={overdue} label="Overdue lessons" hint="Across all companies" />
        <StatCard icon={AlarmClock} tone="amber" value={dueSoon} label="Due soon" hint="Upcoming deadlines" />
      </div>

      <div role="tablist" aria-label="Notification type" className="flex gap-1.5">
        {([['BROADCASTS', 'Announcements', broadcasts.length], ['ALERTS', 'Deadline alerts', alerts.length]] as const).map(([key, label, count]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              'inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-[13px] font-bold transition-colors',
              tab === key ? 'border-border2 bg-cyan-dim text-cyan' : 'border-border text-text3 hover:border-border2 hover:text-text2',
            )}
          >
            {label}
            <span className="rounded-full bg-cyan/10 px-1.5 text-[11px] font-extrabold text-text3">{count}</span>
          </button>
        ))}
      </div>

      {tab === 'BROADCASTS'
        ? (
          <SentAnnouncements
            items={broadcasts}
            showCompany
            onCompose={() => setComposeOpen(true)}
            onChanged={(msg) => { setNotice(msg); startTransition(() => router.refresh()); }}
          />
        )
        : <AlertsTab alerts={alerts} companies={companies} />}

      <ComposeDrawer
        open={composeOpen}
        companies={companies}
        onClose={() => setComposeOpen(false)}
        onSent={(msg) => { setComposeOpen(false); setTab('BROADCASTS'); setNotice(msg); }}
      />
    </div>
  );
}

// ─── Compose drawer ──────────────────────────────────────────────────────────

function ComposeDrawer({ open, companies, onClose, onSent }: {
  open: boolean;
  companies: CompanyLite[];
  onClose: () => void;
  onSent: (message: string) => void;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [audience, setAudience] = useState<Audience>('all');
  const [companyId, setCompanyId] = useState('');
  const [reach, setReach] = useState<number | null>(null);
  const [sendEmail, setSendEmail] = useState(false);
  const [emailEnabled, setEmailEnabled] = useState<boolean | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setReach(null);
    notificationApi.reach(audience, companyId || undefined).then((n) => { if (active) setReach(n); }).catch(() => { if (active) setReach(null); });
    return () => { active = false; };
  }, [open, audience, companyId]);

  useEffect(() => {
    if (!open) return;
    notificationApi.emailEnabled().then(setEmailEnabled).catch(() => setEmailEnabled(false));
  }, [open]);

  const tooMany = sendEmail && reach !== null && reach > EMAIL_MAX;
  const canSend = title.trim().length > 0 && message.trim().length > 0 && !sending && !tooMany;

  const send = async () => {
    if (!canSend) return;
    setSending(true);
    setError(null);
    try {
      await notificationApi.createBroadcast({ title: title.trim(), message: message.trim(), audience, companyId: companyId || undefined, sendEmail });
      const target = companyId ? companies.find((c) => c.id === companyId)?.name ?? 'the company' : 'all companies';
      const emailed = sendEmail;
      setTitle(''); setMessage(''); setAudience('all'); setCompanyId(''); setSendEmail(false);
      startTransition(() => router.refresh());
      onSent(`Announcement sent to ${AUDIENCE_LABEL[audience].toLowerCase()} in ${target}${emailed ? ', and emails are going out in the background' : ''}.`);
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : 'Could not send the announcement.');
    } finally {
      setSending(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="New announcement"
      subtitle="Appears in the notifications of everyone in the audience."
      leading={<span className="flex h-11 w-11 items-center justify-center rounded-cin-lg bg-cyan/10 text-cyan"><Megaphone size={20} /></span>}
      footer={
        <div className="flex gap-2.5">
          <Button variant="secondary" className="w-full" onClick={onClose}>Cancel</Button>
          <Button className="w-full" loading={sending} disabled={!canSend} onClick={send}>
            {!sending && <Send size={15} />} Send announcement
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {error && (
          <div role="alert" className="flex gap-2.5 rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">
            <AlertCircle size={15} className="mt-0.5 shrink-0" />{error}
          </div>
        )}
        <Field label="Title" hint={`${title.length}/${TITLE_MAX}`}>
          <Input placeholder="e.g. New series available" value={title} maxLength={TITLE_MAX} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Message" hint={`${message.length}/${MESSAGE_MAX}`}>
          <Textarea placeholder="What do you want to tell them?" rows={6} value={message} maxLength={MESSAGE_MAX} onChange={(e) => setMessage(e.target.value)} />
        </Field>
        <Field label="Audience">
          <Select value={audience} onChange={(e) => setAudience(e.target.value as Audience)}>
            {AUDIENCES.map((a) => <option key={a} value={a}>{AUDIENCE_LABEL[a]}</option>)}
          </Select>
        </Field>
        <Field label="Company">
          <Select value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
            <option value="">All companies (platform-wide)</option>
            {companies.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <div className="rounded-cin border border-border bg-cyan-dimmer px-4 py-3 text-[12.5px] font-medium text-text2">
          {reach === null ? 'Calculating reach…' : (
            <>This will reach <strong className="text-text">{plural(reach, 'active account')}</strong>.</>
          )}
        </div>

        <label className={cn(
          'flex items-start gap-3 rounded-cin-lg border px-4 py-3.5 transition-colors',
          emailEnabled ? 'cursor-pointer border-border hover:border-border2' : 'cursor-not-allowed border-border opacity-60',
          sendEmail && 'border-border2 bg-cyan-dim',
        )}>
          <input type="checkbox" className="mt-1 h-4 w-4 accent-cyan" checked={sendEmail} disabled={!emailEnabled}
            onChange={(e) => setSendEmail(e.target.checked)} />
          <span className="text-[13px]">
            <span className="flex items-center gap-1.5 font-bold text-text"><Mail size={14} /> Also send by email</span>
            <span className="mt-0.5 block font-medium leading-relaxed text-text3">
              {emailEnabled === false
                ? 'Email delivery isn’t configured on this server.'
                : `Emails everyone above through the server’s mail account (max ${EMAIL_MAX} people per announcement).`}
            </span>
          </span>
        </label>
        {tooMany && (
          <p role="alert" className="flex gap-2 text-[12.5px] font-semibold text-amber">
            <AlertCircle size={14} className="mt-0.5 shrink-0" />
            That’s {reach} people. Pick one company or a narrower audience to email it.
          </p>
        )}
      </div>
    </Drawer>
  );
}

// ─── Deadline alerts ─────────────────────────────────────────────────────────

function AlertsTab({ alerts: initial, companies }: { alerts: DeadlineAlert[]; companies: CompanyLite[] }) {
  const [alerts, setAlerts] = useState(initial);
  const [company, setCompany] = useState('');
  const [type, setType] = useState<'ALL' | 'overdue' | 'due-soon'>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const changeCompany = async (id: string) => {
    setCompany(id);
    setLoading(true);
    setError(null);
    try {
      setAlerts(await notificationApi.listAlerts(id || undefined));
      setPage(1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load alerts');
    } finally {
      setLoading(false);
    }
  };

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...alerts]
      .filter((a) => (type === 'ALL' || a.type === type)
        && (!q || (a.employeeName ?? '').toLowerCase().includes(q) || a.courseTitle.toLowerCase().includes(q) || a.sectionTitle.toLowerCase().includes(q)))
      .sort((a, b) => a.daysUntilDeadline - b.daysUntilDeadline);
  }, [alerts, type, search]);

  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const rows = visible.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-border px-5 py-4 lg:flex-row lg:flex-wrap lg:items-center">
        <div className="flex-1">
          <Input icon={Search} placeholder="Search employee, series or lesson…" value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }} aria-label="Search alerts" />
        </div>
        <Select value={company} onChange={(e) => changeCompany(e.target.value)} className="lg:w-52" aria-label="Filter by company">
          <option value="">All companies</option>
          {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <Select value={type} onChange={(e) => { setType(e.target.value as typeof type); setPage(1); }} className="lg:w-44" aria-label="Filter by type">
          <option value="ALL">All alerts</option>
          <option value="overdue">Overdue</option>
          <option value="due-soon">Due soon</option>
        </Select>
      </div>

      {error && <p role="alert" className="border-b border-border px-5 py-3 text-[13px] font-semibold text-rose">{error}</p>}

      <div className={cn('overflow-x-auto transition-opacity', loading && 'opacity-60')} aria-busy={loading}>
        <table className="w-full min-w-[780px] border-collapse">
          <thead>
            <tr className="border-b border-border bg-cyan/[0.02]">
              {['Employee', 'Series', 'Lesson', 'Deadline'].map((h) => (
                <th key={h} className="px-5 py-3 text-left text-[11px] font-extrabold uppercase tracking-wider text-text3">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={4} className="px-5 py-12 text-center text-sm font-semibold text-text3">
                {alerts.length === 0 ? 'No overdue or upcoming deadlines right now. 🎉' : 'No alerts match these filters.'}
              </td></tr>
            ) : rows.map((a) => {
              const d = a.daysUntilDeadline;
              return (
                <tr key={a.id} className="border-b border-border last:border-0">
                  <td className="px-5 py-3.5 text-[13.5px] font-bold text-text">{a.employeeName ?? '—'}</td>
                  <td className="px-5 py-3.5 text-[13px] font-semibold text-text2">{a.courseTitle}</td>
                  <td className="px-5 py-3.5 text-[13px] font-semibold text-text2">
                    <span className="text-text3">{a.sectionPosition}.</span> {a.sectionTitle}
                  </td>
                  <td className="px-5 py-3.5">
                    {a.type === 'overdue'
                      ? <Badge tone="rose" dot>{-d}d overdue</Badge>
                      : <Badge tone="amber" dot>{d === 0 ? 'Due today' : `Due in ${d}d`}</Badge>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {visible.length > 0 && <Pager current={current} pages={pages} total={visible.length} onPage={setPage} />}
    </Card>
  );
}
