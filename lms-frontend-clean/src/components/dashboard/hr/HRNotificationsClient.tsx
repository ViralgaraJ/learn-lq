'use client';

import { useEffect, useState } from 'react';
import {
  AlarmClock, AlertOctagon, Award, Bell, CheckCheck, Clock, Info, TrendingUp,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { Badge, Button, Card, PageHeader } from '@/components/ui';
import { AnnouncementsFeed } from '@/components/dashboard/shared/AnnouncementsFeed';
import { summarizeEmployee } from '@/data/employees';
import {
  ALERT_META, buildHrNotifications, deadlineToAlert, relativeFromHours,
  type AlertNotification, type AlertType,
} from '@/data/notifications';
import { courseApi, employeeApi, notificationApi } from '@/lib/services';
import { cn } from '@/lib/utils';

const TYPE_ICON: Record<AlertType, LucideIcon> = {
  'at-risk': AlertOctagon,
  overdue: Clock,
  'due-soon': AlarmClock,
  completion: Award,
  milestone: TrendingUp,
  system: Info,
};

type FilterKey = 'all' | AlertType;
const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'due-soon', label: 'Due soon' },
  { key: 'at-risk', label: 'At risk' },
  { key: 'completion', label: 'Completions' },
  { key: 'milestone', label: 'Milestones' },
  { key: 'system', label: 'System' },
];

export function HRNotificationsClient() {
  const [notifications, setNotifications] = useState<AlertNotification[]>([]);

  // Deadline alerts (overdue / due-soon) come from the backend for the HR's
  // company; softer alerts (completions, milestones) are derived from progress.
  useEffect(() => {
    let active = true;
    Promise.all([employeeApi.list(), courseApi.list(), notificationApi.listAlerts()])
      .then(([employees, courses, alerts]) => {
        if (!active) return;
        const derived = buildHrNotifications(employees.map((e) => summarizeEmployee(e, courses)))
          // Backend now owns overdue alerts; keep only the softer derived ones.
          .filter((n) => n.type !== 'overdue' && n.type !== 'at-risk');
        setNotifications([...alerts.map(deadlineToAlert), ...derived]);
      });
    return () => { active = false; };
  }, []);

  const [filter, setFilter] = useState<FilterKey>('all');
  const [read, setRead] = useState<Set<string>>(new Set());

  const unreadCount = notifications.filter((n) => !read.has(n.id)).length;
  const visible = filter === 'all' ? notifications : notifications.filter((n) => n.type === filter);

  const markRead = (id: string) => setRead((prev) => new Set(prev).add(id));
  const markAllRead = () => setRead(new Set(notifications.map((n) => n.id)));

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="Notifications"
        subtitle="Alerts for the HR team — overdue employees, completions, and escalations."
        actions={
          <Button variant="secondary" size="sm" onClick={markAllRead} disabled={unreadCount === 0}>
            <CheckCheck size={14} /> Mark all read
          </Button>
        }
      />

      <AnnouncementsFeed />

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
        <span className="ml-auto inline-flex items-center gap-1.5 text-[12px] font-bold text-text3">
          <Bell size={13} className="text-cyan" /> {unreadCount} unread
        </span>
      </div>

      {visible.length === 0 ? (
        <Card padding="lg" className="flex flex-col items-center gap-3 py-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-cin border border-border2 bg-cyan/10 text-cyan"><Bell size={24} /></div>
          <p className="font-display text-lg font-extrabold text-text">You&apos;re all caught up</p>
          <p className="text-[13px] font-medium text-text2">No notifications in this category.</p>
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
    </div>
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
        className={cn(
          'flex w-full items-start gap-4 px-5 py-4 text-left transition-colors hover:bg-cyan-dimmer',
          unread && 'bg-cyan/[0.03]',
        )}
      >
        <span className={cn(
          'mt-0.5 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-cin border border-border2',
          `bg-${meta.tone}/10 text-${meta.tone}`,
        )}>
          <Icon size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-[13.5px] font-bold text-text">{n.title}</span>
            {unread && <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full bg-cyan shadow-[0_0_6px_var(--cyan)]" />}
          </div>
          <p className="mt-0.5 text-[12.5px] font-medium text-text2">{n.body}</p>
          <div className="mt-1.5 flex items-center gap-2">
            <Badge tone={meta.tone}>{meta.label}</Badge>
            <span className="text-[11.5px] font-semibold text-text3">{n.timeLabel ?? relativeFromHours(n.hoursAgo)}</span>
          </div>
        </div>
      </button>
    </li>
  );
}
