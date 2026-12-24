'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import {
  AlarmClock, AlertCircle, AlertOctagon, Award, Bell, Check, CheckCheck, Clock, Info, Megaphone, Send, TrendingUp,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { Badge, Button, Card, Drawer, Field, Input, PageHeader, Select, Textarea } from '@/components/ui';
import { AnnouncementsFeed } from '@/components/dashboard/shared/AnnouncementsFeed';
import { SentAnnouncements } from '@/components/dashboard/shared/SentAnnouncements';
import { summaryOf } from '@/data/employees';
import {
  ALERT_META, AUDIENCE_LABEL, buildHrNotifications, deadlineToAlert, notifReadStorageKey, readNotifReadSet,
  NOTIF_READ_CHANGED_EVENT, relativeFromHours, syncDeadlineReadState, writeNotifReadSet,
  type AlertNotification, type AlertType, type Audience, type Broadcast,
} from '@/data/notifications';
import { ApiError, courseApi, employeeApi, notificationApi } from '@/lib/services';
import { cn } from '@/lib/utils';
import { digestItems } from '@/components/layout/alertDigest';

const TITLE_MAX = 120;
const MESSAGE_MAX = 2000;
/** HR broadcasts always stay inside their own company; "Administrators" wouldn't reach anyone there. */
const HR_AUDIENCES: Audience[] = ['all', 'employees', 'hr'];

const TYPE_ICON: Record<AlertType, LucideIcon> = {
  'at-risk': AlertOctagon,
  overdue: Clock,
  'due-soon': AlarmClock,
  completion: Award,
  milestone: TrendingUp,
  system: Info,
};

type FilterKey = 'all' | AlertType;
type ReadFilter = 'all' | 'unread' | 'read';
const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'due-soon', label: 'Due soon' },
  { key: 'at-risk', label: 'At risk' },
  { key: 'completion', label: 'Completions' },
  { key: 'milestone', label: 'Milestones' },
  { key: 'system', label: 'System' },
];

/** Deadline alerts listed at once; big companies see the most urgent and a total. */
const ALERT_LIMIT = 500;
/** Completion and milestone notes listed at once. */
const DERIVED_LIMIT = 200;

export function HRNotificationsClient() {
  const { data: session } = useSession();
  const storageKey = notifReadStorageKey('HR', session?.user?.email);

  const [notifications, setNotifications] = useState<AlertNotification[]>([]);
  // Deadline alerts in the whole company, when there are more than are listed here.
  const [alertTotals, setAlertTotals] = useState<{ shown: number; total: number } | null>(null);
  // Today's bell digest ids, so the bell and this page share one read state (H3).
  const [digestIds, setDigestIds] = useState<Partial<Record<'overdue' | 'due-soon', string>>>({});
  useEffect(() => {
    let active = true;
    notificationApi.alertSummary()
      .then((s) => { if (active) setDigestIds(Object.fromEntries(digestItems(s).map((d) => [d.kind, d.id]))); })
      .catch(() => { /* the bell then keeps its own state */ });
    return () => { active = false; };
  }, []);

  // Deadline alerts (overdue / due-soon) come from the backend for the HR's
  // company; softer alerts (completions, milestones) are derived from progress.
  useEffect(() => {
    let active = true;
    Promise.all([employeeApi.list(), courseApi.list(), notificationApi.pageAlerts(undefined, ALERT_LIMIT)])
      .then(([employees, courses, page]) => {
        if (!active) return;
        const alerts = page.items;
        setAlertTotals(page.total > alerts.length ? { shown: alerts.length, total: page.total } : null);
        const derived = buildHrNotifications(employees.map((e) => summaryOf(e, courses)))
          // Backend now owns overdue alerts; keep only the softer derived ones.
          .filter((n) => n.type !== 'overdue' && n.type !== 'at-risk')
          // A big company has thousands of milestones; list a readable number.
          .slice(0, DERIVED_LIMIT);
        setNotifications([...alerts.map(deadlineToAlert), ...derived]);
      });
    return () => { active = false; };
  }, []);

  const [filter, setFilter] = useState<FilterKey>('all');
  const [readFilter, setReadFilter] = useState<ReadFilter>('all');
  // Read state is persisted per-user (localStorage) and shared with the header
  // bell, so marking something read here also clears it there, and vice versa.
  // storageKey only settles once the session loads, so re-read whenever it changes.
  const [read, setRead] = useState<Set<string>>(new Set());
  useEffect(() => { setRead(readNotifReadSet(storageKey)); }, [storageKey]);
  // The bell may mark things read while this page is open.
  useEffect(() => {
    const onChanged = (e: Event) => {
      if ((e as CustomEvent<{ key: string }>).detail?.key === storageKey) setRead(readNotifReadSet(storageKey));
    };
    window.addEventListener(NOTIF_READ_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(NOTIF_READ_CHANGED_EVENT, onChanged);
  }, [storageKey]);
  // The bell's digest is read exactly when every deadline alert it summarises is read here,
  // and its "Mark all read" marks them read here too.
  useEffect(() => {
    const next = syncDeadlineReadState(read, notifications, digestIds);
    if (next === read) return;
    setRead(next);
    writeNotifReadSet(storageKey, next);
  }, [read, notifications, digestIds, storageKey]);
  const [composeOpen, setComposeOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  // Every announcement sent to this company (by HR or an admin), whoever it's for.
  const [sent, setSent] = useState<Broadcast[] | null>(null);
  useEffect(() => {
    let active = true;
    notificationApi.listSent().then((b) => { if (active) setSent(b); }).catch(() => { if (active) setSent([]); });
    return () => { active = false; };
  }, [refreshKey]);

  const unreadCount = notifications.filter((n) => !read.has(n.id)).length;
  const readCount = notifications.length - unreadCount;
  const visible = notifications
    .filter((n) => filter === 'all' || n.type === filter)
    .filter((n) => readFilter === 'all' || (readFilter === 'unread' ? !read.has(n.id) : read.has(n.id)));

  const markRead = (id: string) => {
    setRead((prev) => {
      const next = new Set(prev).add(id);
      writeNotifReadSet(storageKey, next);
      return next;
    });
  };
  const markAllRead = () => {
    // Merge, don't replace: the set also holds announcement ids read from the bell.
    const next = new Set(Array.from(read).concat(notifications.map((n) => n.id)));
    setRead(next);
    writeNotifReadSet(storageKey, next);
  };

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="Notifications"
        subtitle="Alerts for the HR team — overdue employees, completions, and escalations."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={markAllRead} disabled={unreadCount === 0}>
              <CheckCheck size={14} /> Mark all read
            </Button>
            <Button size="sm" onClick={() => setComposeOpen(true)}>
              <Megaphone size={14} /> New announcement
            </Button>
          </div>
        }
      />

      {notice && (
        <div role="status" className="flex items-center gap-3 rounded-cin-lg border border-teal/30 bg-teal/10 px-4 py-3 text-sm font-semibold text-teal">
          <CheckCheck size={16} className="shrink-0" />
          <p className="flex-1">{notice}</p>
          <button onClick={() => setNotice(null)} className="text-teal/70 hover:text-teal" aria-label="Dismiss">✕</button>
        </div>
      )}

      <AnnouncementsFeed refreshKey={refreshKey} />

      {sent && sent.length > 0 && (
        <section aria-label="Sent announcements" className="space-y-3">
          <div className="flex items-center gap-2">
            <Send size={15} className="text-cyan" />
            <h2 className="font-display text-[15px] font-extrabold text-text">Sent to your company</h2>
            <Badge tone="neutral">{sent.length}</Badge>
          </div>
          <SentAnnouncements
            items={sent}
            onCompose={() => setComposeOpen(true)}
            onChanged={(msg) => { setNotice(msg); setRefreshKey((k) => k + 1); }}
          />
        </section>
      )}

      {alertTotals && (
        <p className="rounded-cin-lg border border-border bg-cyan-dimmer px-4 py-3 text-[12.5px] font-semibold text-text2">
          Showing the {alertTotals.shown.toLocaleString()} most urgent of {alertTotals.total.toLocaleString()} deadline alerts.
          To work through everyone, use <Link href="/dashboard/hr/employees" className="font-bold text-cyan hover:underline">Employees</Link>, sorted by most overdue.
        </p>
      )}

      {/* Filter tabs + unread chip */}
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => {
          const count = f.key === 'all' ? notifications.length : notifications.filter((n) => n.type === f.key).length;
          if (count === 0 && f.key !== 'all') return null;
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={cn(
                'rounded-cin border px-3.5 py-1.5 text-[12.5px] font-bold transition-all duration-200',
                filter === f.key
                  ? 'border-border2 bg-cyan-dim text-cyan shadow-glow'
                  : 'border-border text-text3 hover:border-border2 hover:text-text',
              )}
            >
              {f.label} <span className="text-text3">({count})</span>
            </button>
          );
        })}
        <div role="tablist" aria-label="Filter by read status" className="ml-auto flex items-center gap-1 rounded-cin border border-border bg-cyan-dimmer p-1">
          {([['all', `All (${notifications.length})`], ['unread', `Unread (${unreadCount})`], ['read', `Read (${readCount})`]] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={readFilter === key}
              onClick={() => setReadFilter(key)}
              className={cn(
                'rounded-md px-2.5 py-1 text-[11.5px] font-bold transition-all duration-200',
                readFilter === key ? 'bg-cyan-dim text-cyan shadow-glow' : 'text-text3 hover:text-text',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <Card padding="lg" className="flex flex-col items-center gap-3 py-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-cin border border-border2 bg-cyan/10 text-cyan"><Bell size={24} /></div>
          <p className="font-display text-lg font-extrabold text-text">You&apos;re all caught up</p>
          <p className="text-[13px] font-medium text-text2">
            {readFilter === 'unread' ? 'No unread notifications.' : readFilter === 'read' ? 'Nothing read yet in this category.' : 'No notifications in this category.'}
          </p>
        </Card>
      ) : (
        <Card padding="none">
          <ul>
            {visible.map((n, idx) => (
              <NotificationRow
                key={n.id}
                n={n}
                unread={!read.has(n.id)}
                last={idx === visible.length - 1}
                onRead={() => markRead(n.id)}
              />
            ))}
          </ul>
        </Card>
      )}

      <ComposeDrawer
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        onSent={(msg) => { setComposeOpen(false); setRefreshKey((k) => k + 1); setNotice(msg); }}
      />
    </div>
  );
}

function ComposeDrawer({ open, onClose, onSent }: {
  open: boolean;
  onClose: () => void;
  onSent: (message: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [audience, setAudience] = useState<Audience>('employees');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSend = title.trim().length > 0 && message.trim().length > 0 && !sending;

  const send = async () => {
    if (!canSend) return;
    setSending(true);
    setError(null);
    try {
      await notificationApi.createBroadcast({ title: title.trim(), message: message.trim(), audience });
      const audienceLabel = AUDIENCE_LABEL[audience].toLowerCase();
      setTitle(''); setMessage(''); setAudience('employees');
      onSent(`Announcement sent to ${audienceLabel} in your company.`);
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
      subtitle="Appears in the notifications of everyone in your company's audience."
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
          <Input placeholder="e.g. Office closed on Friday" value={title} maxLength={TITLE_MAX} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Message" hint={`${message.length}/${MESSAGE_MAX}`}>
          <Textarea placeholder="What do you want to tell them?" rows={6} value={message} maxLength={MESSAGE_MAX} onChange={(e) => setMessage(e.target.value)} />
        </Field>
        <Field label="Audience" hint="Only reaches people in your own company.">
          <Select value={audience} onChange={(e) => setAudience(e.target.value as Audience)}>
            {HR_AUDIENCES.map((a) => <option key={a} value={a}>{AUDIENCE_LABEL[a]}</option>)}
          </Select>
        </Field>
      </div>
    </Drawer>
  );
}

function NotificationRow({ n, unread, last, onRead }: {
  n: AlertNotification; unread: boolean; last: boolean; onRead: () => void;
}) {
  const Icon = TYPE_ICON[n.type];
  const meta = ALERT_META[n.type];
  return (
    <li className={last ? '' : 'border-b border-border'}>
      <button
        type="button"
        onClick={onRead}
        aria-label={unread ? `${n.title} — unread, mark as read` : n.title}
        className={cn(
          'flex w-full items-start gap-4 border-l-2 px-[18px] py-4 text-left transition-colors hover:bg-cyan-dimmer',
          unread ? 'border-l-cyan bg-cyan/[0.07]' : 'border-l-transparent',
        )}
      >
        <span className={cn(
          'mt-0.5 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-cin border',
          unread ? cn(`border-border2 bg-${meta.tone}/10 text-${meta.tone}`) : 'border-border bg-white/[0.03] text-text3 opacity-70',
        )}>
          <Icon size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className={cn('truncate text-[13.5px]', unread ? 'font-extrabold text-text' : 'font-semibold text-text3')}>{n.title}</span>
            {unread ? (
              <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full bg-cyan shadow-[0_0_6px_var(--cyan)]" />
            ) : (
              <span className="flex shrink-0 items-center gap-1 text-[10.5px] font-bold uppercase tracking-wider text-text3">
                <Check size={11} /> Read
              </span>
            )}
          </div>
          <p className={cn('mt-0.5 text-[12.5px] font-medium', unread ? 'text-text2' : 'text-text3')}>{n.body}</p>
          <div className="mt-1.5 flex items-center gap-2">
            <Badge tone={unread ? meta.tone : 'neutral'}>{meta.label}</Badge>
            <span className="text-[11.5px] font-semibold text-text3">{n.timeLabel ?? relativeFromHours(n.hoursAgo)}</span>
          </div>
        </div>
      </button>
    </li>
  );
}
