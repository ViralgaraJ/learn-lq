'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlarmClock, Bell, CheckCircle2, Clock } from 'lucide-react';

import { Badge, Card, PageHeader } from '@/components/ui';
import { AnnouncementsFeed } from '@/components/dashboard/shared/AnnouncementsFeed';
import { ALERT_META, deadlineToAlert, type AlertNotification } from '@/data/notifications';
import { notificationApi } from '@/lib/services';
import { cn } from '@/lib/utils';

export function EmployeeNotificationsClient() {
  const [alerts, setAlerts] = useState<AlertNotification[] | null>(null);

  useEffect(() => {
    let active = true;
    notificationApi.listAlerts()
      .then((a) => { if (active) setAlerts(a.map(deadlineToAlert)); })
      .catch(() => { if (active) setAlerts([]); });
    return () => { active = false; };
  }, []);

  const overdue = (alerts ?? []).filter((a) => a.type === 'overdue').length;
  const dueSoon = (alerts ?? []).filter((a) => a.type === 'due-soon').length;

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="Notifications"
        subtitle="Deadlines that need your attention — overdue and upcoming lessons."
      />

      <AnnouncementsFeed />

      {alerts !== null && alerts.length > 0 && (
        <div className="flex flex-wrap gap-3">
          <span className="inline-flex items-center gap-2 rounded-cin border border-rose/30 bg-rose/10 px-3.5 py-1.5 text-[12.5px] font-bold text-rose">
            <Clock size={14} /> {overdue} overdue
          </span>
          <span className="inline-flex items-center gap-2 rounded-cin border border-amber/30 bg-amber/10 px-3.5 py-1.5 text-[12.5px] font-bold text-amber">
            <AlarmClock size={14} /> {dueSoon} due soon
          </span>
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
      ) : (
        <Card padding="none">
          <ul>
            {alerts.map((n, idx) => {
              const meta = ALERT_META[n.type];
              const Icon = n.type === 'overdue' ? Clock : AlarmClock;
              return (
                <li key={n.id} className={idx < alerts.length - 1 ? 'border-b border-border' : ''}>
                  <div className="flex items-start gap-4 px-5 py-4">
                    <span className={cn(
                      'mt-0.5 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-cin border border-border2',
                      `bg-${meta.tone}/10 text-${meta.tone}`,
                    )}>
                      <Icon size={18} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-bold text-text">{n.title}</div>
                      <p className="mt-0.5 text-[12.5px] font-medium text-text2">{n.body}</p>
                      <div className="mt-1.5 flex items-center gap-2">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                        {n.timeLabel && <span className="text-[11.5px] font-semibold text-text3">{n.timeLabel}</span>}
                      </div>
                    </div>
                  </div>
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
