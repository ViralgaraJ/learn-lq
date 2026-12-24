'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, Clock, Wrench, XCircle } from 'lucide-react';

import { Badge, Card, type BadgeTone } from '@/components/ui';
import {
  COMPONENT_LABEL, STATE_LABEL, formatDowntime, formatPercent, statusApi, uptimeTone,
  type PublicStatus, type StatusNotice, type StatusState,
} from '@/lib/services/status';
import { cn, formatDate, formatDateTime } from '@/lib/utils';

const REFRESH_MS = 60_000;

const STATE_STYLE: Record<StatusState, { wrap: string; icon: typeof CheckCircle2 }> = {
  OPERATIONAL: { wrap: 'border-teal/30 bg-teal/10 text-teal', icon: CheckCircle2 },
  MAINTENANCE: { wrap: 'border-cyan/30 bg-cyan-dim text-cyan', icon: Wrench },
  DEGRADED: { wrap: 'border-amber/30 bg-amber/10 text-amber', icon: AlertTriangle },
  OUTAGE: { wrap: 'border-rose/30 bg-rose/10 text-rose', icon: XCircle },
};
const STATE_TONE: Record<StatusState, BadgeTone> = { OPERATIONAL: 'teal', MAINTENANCE: 'cyan', DEGRADED: 'amber', OUTAGE: 'rose' };
const BAR_TONE = { good: 'bg-teal', warn: 'bg-amber', bad: 'bg-rose', none: 'bg-white/10' } as const;

export function noticeLabel(n: StatusNotice): { text: string; tone: BadgeTone } {
  if (n.kind === 'MAINTENANCE') return { text: 'Maintenance', tone: 'cyan' };
  return n.impact === 'OUTAGE' ? { text: 'Outage', tone: 'rose' } : { text: 'Degraded', tone: 'amber' };
}

export function StatusPageClient() {
  const [status, setStatus] = useState<PublicStatus | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    statusApi.current().then((s) => { setStatus(s); setFailed(false); }).catch(() => setFailed(true));
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => clearInterval(t);
  }, [load]);

  if (!status) {
    return failed ? <Unreachable /> : <p className="text-center text-sm font-semibold text-text2">Checking…</p>;
  }

  const style = STATE_STYLE[status.overall];
  const Icon = style.icon;
  return (
    <>
      {failed && <Unreachable compact />}
      <div className={cn('flex items-center gap-3 rounded-cin-lg border px-5 py-4', style.wrap)} role="status">
        <Icon size={24} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-display text-lg font-extrabold">{STATE_LABEL[status.overall]}</p>
          <p className="text-xs font-semibold opacity-80">Checked {formatDateTime(status.generatedAt)} · refreshes every minute</p>
        </div>
      </div>

      {status.active.length > 0 && (
        <section aria-labelledby="active" className="space-y-3">
          <h2 id="active" className="text-sm font-extrabold uppercase tracking-wider text-text3">Happening now</h2>
          {status.active.map((n) => <NoticeCard key={n.id} notice={n} />)}
        </section>
      )}

      <Card padding="none">
        <ul>
          {status.components.map((c, i) => (
            <li key={c.name} className={cn('flex items-center justify-between gap-3 px-5 py-3.5', i > 0 && 'border-t border-border')}>
              <span className="text-[14px] font-bold text-text">{c.name}</span>
              <Badge tone={STATE_TONE[c.status]} dot>{COMPONENT_LABEL[c.status]}</Badge>
            </li>
          ))}
        </ul>
      </Card>

      <UptimeCard uptime={status.uptime} />

      {status.upcoming.length > 0 && (
        <section aria-labelledby="upcoming" className="space-y-3">
          <h2 id="upcoming" className="text-sm font-extrabold uppercase tracking-wider text-text3">Planned maintenance</h2>
          {status.upcoming.map((n) => <NoticeCard key={n.id} notice={n} />)}
        </section>
      )}

      <section aria-labelledby="past" className="space-y-3">
        <h2 id="past" className="text-sm font-extrabold uppercase tracking-wider text-text3">Past 14 days</h2>
        {status.recent.length === 0
          ? <p className="text-sm font-semibold text-text3">No incidents or maintenance in the past 14 days.</p>
          : status.recent.map((n) => <NoticeCard key={n.id} notice={n} />)}
      </section>

      <p className="text-center text-xs font-semibold text-text3">
        How uptime is measured and what we promise: <Link href="/sla" className="text-cyan hover:underline">Service levels</Link>
      </p>
    </>
  );
}

function UptimeCard({ uptime }: { uptime: PublicStatus['uptime'] }) {
  return (
    <Card padding="md" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-[15px] font-extrabold text-text">Uptime, last 90 days</h2>
          <p className="text-xs font-semibold text-text3">
            Target {uptime.target}% each month
            {uptime.monitoringSince ? ` · measured since ${formatDate(uptime.monitoringSince)}` : ' · measuring starts with this release'}
          </p>
        </div>
        <div className="flex gap-5 text-right">
          <Figure label="30 days" value={uptime.last30Days} />
          <Figure label="90 days" value={uptime.last90Days} />
        </div>
      </div>
      <div className="flex h-9 items-stretch gap-[2px]" role="img"
        aria-label={`Daily uptime for the last ${uptime.days.length} days`}>
        {uptime.days.map((d) => (
          <span key={d.date}
            title={`${formatDate(d.date)}: ${d.percent == null ? 'no data' : `${formatPercent(d.percent)} · ${formatDowntime(d.downMinutes)}`}`}
            className={cn('min-w-[2px] flex-1 rounded-sm', BAR_TONE[uptimeTone(d.percent, uptime.target)])} />
        ))}
      </div>
      <div className="flex justify-between text-[11px] font-semibold text-text3">
        <span>{uptime.days.length} days ago</span><span>Today</span>
      </div>
    </Card>
  );
}

function Figure({ label, value }: { label: string; value?: number | null }) {
  return (
    <div>
      <div className="font-display text-xl font-extrabold text-text">{formatPercent(value)}</div>
      <div className="text-[11px] font-bold uppercase tracking-wider text-text3">{label}</div>
    </div>
  );
}

function NoticeCard({ notice }: { notice: StatusNotice }) {
  const label = noticeLabel(notice);
  return (
    <Card padding="md" className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={label.tone}>{label.text}</Badge>
        {notice.endedAt && <Badge tone="neutral">{notice.kind === 'MAINTENANCE' ? 'Completed' : 'Resolved'}</Badge>}
        <h3 className="min-w-0 flex-1 text-[14px] font-extrabold text-text">{notice.title}</h3>
      </div>
      <p className="flex items-center gap-1.5 text-xs font-semibold text-text3">
        <Clock size={12} aria-hidden />
        {formatDateTime(notice.startsAt)}
        {notice.endsAt && !notice.endedAt && ` – ${formatDateTime(notice.endsAt)} (planned)`}
        {notice.endedAt && ` – ${formatDateTime(notice.endedAt)}`}
      </p>
      <p className="whitespace-pre-line text-[13px] font-medium text-text2">{notice.message}</p>
      {notice.updates.length > 0 && (
        <ol className="space-y-1.5 border-l border-border pl-3">
          {notice.updates.map((u) => (
            <li key={u.createdAt + u.message} className="text-[12.5px] font-medium text-text2">
              <span className="font-bold text-text3">{formatDateTime(u.createdAt)}</span>
              {u.resolved && <span className="font-bold text-teal"> · Resolved</span>} — {u.message}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

function Unreachable({ compact = false }: { compact?: boolean }) {
  return (
    <div role="alert" className="rounded-cin-lg border border-rose/30 bg-rose/10 px-5 py-4 text-rose">
      <p className="font-display font-extrabold">{compact ? 'Lost contact with the service' : 'We can’t reach the service right now'}</p>
      <p className="text-xs font-semibold opacity-80">
        This usually means the platform is down or your connection dropped. The page keeps trying every minute.
      </p>
    </div>
  );
}
