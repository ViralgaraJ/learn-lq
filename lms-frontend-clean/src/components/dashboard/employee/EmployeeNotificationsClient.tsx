'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { AlarmClock, Bell, Check, CheckCheck, CheckCircle2, ChevronRight, Clock } from 'lucide-react';

import { Badge, Button, Card, PageHeader } from '@/components/ui';
import { AnnouncementsFeed } from '@/components/dashboard/shared/AnnouncementsFeed';
import {
  notifReadStorageKey, readNotifReadSet, writeNotifReadSet, type DeadlineAlert,
} from '@/data/notifications';
import { notificationApi } from '@/lib/services';
import { cn } from '@/lib/utils';

type ReadFilter = 'all' | 'unread' | 'read';

export function EmployeeNotificationsClient() {
  const { data: session } = useSession();
  const storageKey = notifReadStorageKey('EMPLOYEE', session?.user?.email);

  const [alerts, setAlerts] = useState<DeadlineAlert[] | null>(null);
  const [read, setRead] = useState<Set<string>>(new Set());
  const [readFilter, setReadFilter] = useState<ReadFilter>('all');

  useEffect(() => {
    let active = true;
    notificationApi.listAlerts()
      .then((a) => { if (active) setAlerts(a); })
      .catch(() => { if (active) setAlerts([]); });
    return () => { active = false; };
  }, []);

  // storageKey only settles once the session loads, so re-read whenever it changes.
  useEffect(() => { setRead(readNotifReadSet(storageKey)); }, [storageKey]);

  const overdue = (alerts ?? []).filter((a) => a.type === 'overdue').length;
  const dueSoon = (alerts ?? []).filter((a) => a.type === 'due-soon').length;
  const unreadCount = (alerts ?? []).filter((a) => !read.has(a.id)).length;
  const readCount = (alerts ?? []).length - unreadCount;

  const visible = (alerts ?? []).filter((a) =>
    readFilter === 'all' || (readFilter === 'unread' ? !read.has(a.id) : read.has(a.id)));

  const markRead = (id: string) => {
    setRead((prev) => {
      const next = new Set(prev).add(id);
      writeNotifReadSet(storageKey, next);
      return next;
    });
  };
  const markAllRead = () => {
    // Merge, don't replace: the set also holds announcement ids read from the bell.
    const next = new Set(Array.from(read).concat((alerts ?? []).map((a) => a.id)));
    setRead(next);
    writeNotifReadSet(storageKey, next);
  };

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="Notifications"
        subtitle="Deadlines that need your attention — overdue and upcoming lessons."
        actions={
          <Button variant="secondary" size="sm" onClick={markAllRead} disabled={unreadCount === 0}>
            <CheckCheck size={14} /> Mark all read
          </Button>
        }
      />

      <AnnouncementsFeed />

      {alerts !== null && alerts.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-2 rounded-cin border border-rose/30 bg-rose/10 px-3.5 py-1.5 text-[12.5px] font-bold text-rose">
            <Clock size={14} /> {overdue} overdue
          </span>
          <span className="inline-flex items-center gap-2 rounded-cin border border-amber/30 bg-amber/10 px-3.5 py-1.5 text-[12.5px] font-bold text-amber">
            <AlarmClock size={14} /> {dueSoon} due soon
          </span>
          <div role="tablist" aria-label="Filter by read status" className="ml-auto flex items-center gap-1 rounded-cin border border-border bg-cyan-dimmer p-1">
            {([['all', `All (${alerts.length})`], ['unread', `Unread (${unreadCount})`], ['read', `Read (${readCount})`]] as const).map(([key, label]) => (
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
      )}

      {alerts === null ? (
        <Card padding="lg" className="text-center text-sm font-semibold text-text2">Loading…</Card>
      ) : alerts.length === 0 ? (
        <Card padding="lg" className="flex flex-col items-center gap-3 py-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-cin border border-border2 bg-teal/10 text-teal"><CheckCircle2 size={24} /></div>
          <p className="font-display text-lg font-extrabold text-text">You&apos;re on track 🎉</p>
          <p className="text-[13px] font-medium text-text2">No overdue or upcoming deadlines right now.</p>
        </Card>
      ) : visible.length === 0 ? (
        <Card padding="lg" className="flex flex-col items-center gap-3 py-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-cin border border-border2 bg-cyan/10 text-cyan"><Bell size={24} /></div>
          <p className="font-display text-lg font-extrabold text-text">
            {readFilter === 'unread' ? 'No unread notifications.' : 'Nothing read yet.'}
          </p>
        </Card>
      ) : (
        <Card padding="none">
          <ul>
            {visible.map((a, idx) => {
              const unread = !read.has(a.id);
              const overdueType = a.type === 'overdue';
              const Icon = overdueType ? Clock : AlarmClock;
              const timeLabel = overdueType ? `${-a.daysUntilDeadline}d overdue` : a.daysUntilDeadline === 0 ? 'Due today' : `Due in ${a.daysUntilDeadline}d`;
              return (
                <li key={a.id} className={idx < visible.length - 1 ? 'border-b border-border' : ''}>
                  <Link
                    href={`/dashboard/employee/courses/${a.courseSlug}`}
                    onClick={() => markRead(a.id)}
                    aria-label={unread ? `${a.title} — unread, opens the course` : a.title}
                    className={cn(
                      'flex items-start gap-4 border-l-2 px-[18px] py-4 transition-colors hover:bg-cyan-dimmer',
                      unread ? 'border-l-cyan bg-cyan/[0.07]' : 'border-l-transparent',
                    )}
                  >
                    <span className={cn(
                      'mt-0.5 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-cin border',
                      unread
                        ? cn('border-border2', overdueType ? 'bg-rose/10 text-rose' : 'bg-amber/10 text-amber')
                        : 'border-border bg-white/[0.03] text-text3 opacity-70',
                    )}>
                      <Icon size={18} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className={cn('truncate text-[13.5px]', unread ? 'font-extrabold text-text' : 'font-semibold text-text3')}>{a.title}</span>
                        {unread ? (
                          <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full bg-cyan shadow-[0_0_6px_var(--cyan)]" />
                        ) : (
                          <span className="flex shrink-0 items-center gap-1 text-[10.5px] font-bold uppercase tracking-wider text-text3">
                            <Check size={11} /> Read
                          </span>
                        )}
                      </div>
                      <p className={cn('mt-0.5 text-[12.5px] font-medium', unread ? 'text-text2' : 'text-text3')}>{a.body}</p>
                      <div className="mt-1.5 flex items-center gap-2">
                        <Badge tone={unread ? (overdueType ? 'rose' : 'amber') : 'neutral'}>{overdueType ? 'Overdue' : 'Due soon'}</Badge>
                        <span className="text-[11.5px] font-semibold text-text3">{timeLabel}</span>
                      </div>
                    </div>
                    <ChevronRight size={15} className="mt-2 hidden shrink-0 text-text3 sm:block" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <p className="text-[12.5px] font-medium text-text3">
        <Bell size={12} className="mr-1 inline text-cyan" />
        Jump back into <Link href="/dashboard/employee/courses" className="font-bold text-cyan hover:underline">My Courses</Link> to catch up.
      </p>
    </div>
  );
}
