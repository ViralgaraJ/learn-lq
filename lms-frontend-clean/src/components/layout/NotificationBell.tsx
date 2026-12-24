'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AlarmClock, Bell, Check, CheckCheck, Clock, Megaphone, RefreshCw } from 'lucide-react';

import {
  NOTIF_READ_CHANGED_EVENT, markAllMarker, notifReadStorageKey, readNotifReadSet, relativeFromDate, updatedSinceRead, writeNotifReadSet,
  type Broadcast, type DeadlineAlert,
} from '@/data/notifications';
import { notificationApi } from '@/lib/services';
import type { AlertSummary } from '@/lib/services/notifications';
import { cn } from '@/lib/utils';
import type { UserRole } from '@/types';
import { digestItems } from './alertDigest';

/** An employee's bell lists their most urgent lessons only; the Notifications page has the rest. */
const BELL_ALERT_LIMIT = 50;

interface FeedItem {
  id: string;
  kind: 'overdue' | 'due-soon' | 'announcement';
  title: string;
  body: string;
  meta: string;
  href: string;
  /** Sort weight: overdue first, then due soon, then announcements (newest first). */
  weight: number;
  /** Announcements: the id the server records reads under. */
  broadcastId?: string;
  /** Announcements: already opened (on any device) since its last edit. */
  serverRead?: boolean;
}

const REFRESH_MS = 120_000;
const MAX_ITEMS = 8;

const KIND_STYLE = {
  overdue: { Icon: Clock, cls: 'bg-rose/10 text-rose' },
  'due-soon': { Icon: AlarmClock, cls: 'bg-amber/10 text-amber' },
  announcement: { Icon: Megaphone, cls: 'bg-cyan/10 text-cyan' },
} as const;

function alertMeta(days: number): string {
  if (days < 0) return `${-days}d overdue`;
  return days === 0 ? 'Due today' : `Due in ${days}d`;
}

/**
 * Header bell: shows a live unread count and opens a compact feed (deadline alerts
 * and announcements) instead of navigating away. The full page stays one click away.
 */
const isDigest = (i: { id: string }) => i.id.startsWith('digest-');

export function NotificationBell({ role, email }: { role: UserRole; email?: string | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const base = `/dashboard/${role.toLowerCase()}`;
  const storageKey = notifReadStorageKey(role, email);

  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<FeedItem[] | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [read, setRead] = useState<Set<string>>(new Set());
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setRead(readNotifReadSet(storageKey)); }, [storageKey]);

  // Another surface (the full Notifications page) may mark items read while
  // the bell stays mounted; pick that up without waiting for a reload.
  useEffect(() => {
    const onChanged = (e: Event) => {
      const key = (e as CustomEvent<{ key: string }>).detail?.key;
      if (key === storageKey) setRead(readNotifReadSet(storageKey));
    };
    window.addEventListener(NOTIF_READ_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(NOTIF_READ_CHANGED_EVENT, onChanged);
  }, [storageKey]);

  const load = useCallback(async (background = false) => {
    setLoading(true);
    // HR and admins get daily summaries: one item per employee and lesson doesn't scale
    // to companies with thousands of staff. Employees still get each of their own lessons.
    const staff = role !== 'EMPLOYEE';
    const [alerts, broadcasts] = await Promise.allSettled([
      staff
        ? notificationApi.alertSummary({ background })
        : notificationApi.listAlerts(undefined, BELL_ALERT_LIMIT, { background }),
      notificationApi.listBroadcasts({ background }),
    ]);
    if (alerts.status === 'rejected' && broadcasts.status === 'rejected') {
      setError(true);
      setLoading(false);
      return;
    }
    const feed: FeedItem[] = [];
    if (alerts.status === 'fulfilled' && staff) {
      digestItems(alerts.value as AlertSummary).forEach((d, i) => {
        feed.push({ ...d, href: `${base}/notifications`, weight: i });
      });
    } else if (alerts.status === 'fulfilled') {
      (alerts.value as DeadlineAlert[]).forEach((a) => {
        const overdue = a.type === 'overdue';
        feed.push({
          id: a.id,
          kind: a.type,
          title: role === 'EMPLOYEE' ? a.sectionTitle : `${a.employeeName ?? 'An employee'}: ${a.sectionTitle}`,
          body: a.courseTitle,
          meta: alertMeta(a.daysUntilDeadline),
          href: role === 'EMPLOYEE' ? `${base}/series/${a.courseSlug}` : `${base}/notifications`,
          // Most overdue first, then soonest deadline.
          weight: (overdue ? 0 : 1_000_000) + a.daysUntilDeadline + 10_000,
        });
      });
    }
    if (broadcasts.status === 'fulfilled') {
      (broadcasts.value as Broadcast[]).slice(0, 5).forEach((b) => {
        const updated = updatedSinceRead(b);
        feed.push({
          // An edit makes it a new item, so it shows as unread again.
          id: `bc-${b.id}${b.editedAt ? `@${b.editedAt}` : ''}`,
          kind: 'announcement',
          title: updated ? `Updated: ${b.title}` : b.title,
          body: b.message,
          meta: b.editedAt ? `${relativeFromDate(b.sentAt)} · edited` : relativeFromDate(b.sentAt),
          href: `${base}/notifications`,
          weight: 2_000_000 - new Date(b.sentAt).getTime() / 1e9,
          broadcastId: b.id.startsWith('welcome-') ? undefined : b.id,
          serverRead: !!b.readAt && !updated,
        });
      });
    }
    feed.sort((a, b) => a.weight - b.weight);
    setItems(feed);
    setError(false);
    setLoading(false);
  }, [base, role]);

  // Load on mount for the badge, then keep it fresh.
  useEffect(() => {
    load();
    const t = setInterval(() => load(true), REFRESH_MS);
    return () => clearInterval(t);
  }, [load]);

  // Refresh whenever the panel opens.
  useEffect(() => { if (open) load(); }, [open, load]);

  // Close on outside click, Escape, or navigation.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  useEffect(() => { setOpen(false); }, [pathname]);

  // Opening the full Notifications page counts as reading everything the bell
  // shows, so the badge clears. Re-runs when a refresh brings in new items while
  // the user is still on that page.
  const onNotificationsPage = pathname === `${base}/notifications`;
  // HR's Notifications page tracks each deadline alert as read or unread; the bell's
  // digest follows it instead of being cleared just because the page was opened.
  const pageOwnsDigests = role === 'HR';
  useEffect(() => {
    if (!onNotificationsPage || !items) return;
    const current = readNotifReadSet(storageKey);
    // HR's deadline digests are read on the page itself, alert by alert (H3).
    const unseen = items.filter((i) => !current.has(i.id) && !i.serverRead && !(pageOwnsDigests && isDigest(i)));
    if (unseen.length === 0) return;
    unseen.forEach((i) => current.add(i.id));
    setRead(current);
    writeNotifReadSet(storageKey, current);
  }, [onNotificationsPage, items, storageKey, pageOwnsDigests]);

  const visible = useMemo(() => (items ?? []).slice(0, MAX_ITEMS), [items]);
  const isRead = useCallback((i: FeedItem) => read.has(i.id) || !!i.serverRead, [read]);
  const unread = useMemo(() => (items ?? []).filter((i) => !isRead(i)).length, [items, isRead]);
  const total = items?.length ?? 0;

  const markRead = (ids: string[], { all = false } = {}) => {
    const next = new Set(read);
    ids.forEach((id) => next.add(id));
    // "Mark all read" also marks the alerts behind each digest read on the page.
    if (all && pageOwnsDigests) {
      (items ?? []).filter((i) => ids.includes(i.id) && isDigest(i)).forEach((i) => next.add(markAllMarker(i.id)));
    }
    setRead(next);
    writeNotifReadSet(storageKey, next);
    // Announcements are also recorded on the server: HR sees who has read them, and they
    // stay read on the reader's other devices.
    const announcements = (items ?? [])
      .filter((i) => ids.includes(i.id) && i.broadcastId && !i.serverRead)
      .map((i) => i.broadcastId as string);
    if (announcements.length > 0) notificationApi.markRead(announcements).catch(() => { /* kept locally */ });
  };

  const openItem = (item: FeedItem) => {
    // A digest is read once its alerts are read on the page, not by opening the list.
    if (!(pageOwnsDigests && isDigest(item))) markRead([item.id]);
    setOpen(false);
    router.push(item.href);
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'relative flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-cin border bg-cyan-dimmer text-text2 transition-all duration-200',
          'hover:border-border2 hover:bg-cyan-dim hover:text-cyan hover:shadow-glow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan/40',
          open ? 'border-border2 bg-cyan-dim text-cyan' : 'border-border',
        )}
      >
        <Bell size={16} />
        {unread > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-void bg-rose px-1 text-[10px] font-extrabold leading-none text-white shadow-[0_0_6px_rgba(255,71,120,0.55)]">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="fixed inset-x-3 top-[68px] z-50 animate-panel-in overflow-hidden rounded-cin-lg border border-border2 bg-void3 shadow-[0_16px_48px_rgba(0,0,0,0.6),0_0_0_1px_rgba(56,182,255,0.06)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-[390px]"
        >
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <h2 className="font-display text-[15px] font-extrabold text-text">Notifications</h2>
            {unread > 0 && (
              <span className="rounded-full bg-rose/15 px-2 py-0.5 text-[11px] font-extrabold text-rose">{unread} new</span>
            )}
            <div className="flex-1" />
            <button
              type="button"
              onClick={() => load()}
              aria-label="Refresh notifications"
              className="flex h-7 w-7 items-center justify-center rounded-md text-text3 transition-colors hover:bg-cyan-dimmer hover:text-cyan"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              disabled={unread === 0}
              onClick={() => markRead((items ?? []).map((i) => i.id), { all: true })}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-bold text-cyan transition-colors hover:bg-cyan-dimmer disabled:cursor-not-allowed disabled:text-text3 disabled:hover:bg-transparent"
            >
              <CheckCheck size={13} /> Mark all read
            </button>
          </div>

          <div className="max-h-[min(440px,60vh)] overflow-y-auto">
            {items === null && !error ? (
              <div className="space-y-2 p-3">
                {[0, 1, 2].map((i) => <div key={i} className="h-14 animate-pulse rounded-cin bg-cyan/[0.06]" />)}
              </div>
            ) : error && items === null ? (
              <div className="px-5 py-9 text-center">
                <p className="text-[13px] font-semibold text-text2">Couldn’t load notifications.</p>
                <button type="button" onClick={() => load()} className="mt-2 text-[12.5px] font-bold text-cyan hover:underline">Try again</button>
              </div>
            ) : visible.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-teal/10 text-teal"><CheckCheck size={20} /></span>
                <p className="font-display text-[14px] font-extrabold text-text">You’re all caught up</p>
                <p className="mt-0.5 text-[12px] font-medium text-text3">No deadlines or announcements right now.</p>
              </div>
            ) : (
              <ul>
                {visible.map((item) => {
                  const { Icon, cls } = KIND_STYLE[item.kind];
                  const seen = isRead(item);
                  return (
                    <li key={item.id} className="border-b border-border last:border-0">
                      <button
                        type="button"
                        onClick={() => openItem(item)}
                        className={cn(
                          'flex w-full items-start gap-3 border-l-2 px-[14px] py-3 text-left transition-colors hover:bg-cyan-dimmer focus-visible:bg-cyan-dimmer focus-visible:outline-none',
                          seen ? 'border-l-transparent' : 'border-l-cyan bg-cyan/[0.07]',
                        )}
                      >
                        <span className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-cin', seen ? 'bg-white/[0.03] text-text3 opacity-70' : cls)}><Icon size={15} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-start gap-2">
                            <span className={cn('min-w-0 flex-1 truncate text-[13px]', seen ? 'font-semibold text-text3' : 'font-extrabold text-text')}>{item.title}</span>
                            {seen
                              ? <Check size={12} className="mt-0.5 shrink-0 text-text3" aria-label="Read" />
                              : <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-cyan" aria-label="Unread" />}
                          </span>
                          <span className={cn('mt-0.5 line-clamp-1 block text-[12px] font-medium', seen ? 'text-text3' : 'text-text2')}>{item.body}</span>
                          <span className={cn('mt-1 block text-[11px] font-bold', seen ? 'text-text3' : item.kind === 'overdue' ? 'text-rose' : item.kind === 'due-soon' ? 'text-amber' : 'text-text3')}>{item.meta}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="border-t border-border bg-cyan/[0.02] px-4 py-2.5 text-center">
            <Link href={`${base}/notifications`} onClick={() => setOpen(false)} className="text-[12.5px] font-extrabold text-cyan hover:underline">
              View all notifications{total > MAX_ITEMS ? ` (${total})` : ''}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
