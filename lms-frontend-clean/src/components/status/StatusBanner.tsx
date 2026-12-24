'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Wrench, X } from 'lucide-react';

import { bannerNotices, statusApi, type StatusNotice } from '@/lib/services/status';
import { cn, formatDateTime } from '@/lib/utils';

const REFRESH_MS = 2 * 60_000;
const DISMISSED_KEY = 'lms:status-banner-dismissed';

function readDismissed(): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(DISMISSED_KEY) ?? '[]');
  } catch {
    return [];
  }
}

/**
 * Open incidents and maintenance starting within two days, above every dashboard page.
 * A dismissed notice stays hidden for the rest of the browser session; a new one shows again.
 */
export function StatusBanner() {
  const [notices, setNotices] = useState<StatusNotice[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);

  useEffect(() => {
    setDismissed(readDismissed());
    // A failure here is not shown: the page itself will say if the service is down.
    const load = () => statusApi.current().then((s) => setNotices(bannerNotices(s))).catch(() => {});
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => clearInterval(t);
  }, []);

  const visible = notices.filter((n) => !dismissed.includes(n.id));
  if (visible.length === 0) return null;

  const dismiss = (id: string) => {
    const next = [...dismissed, id];
    setDismissed(next);
    try { sessionStorage.setItem(DISMISSED_KEY, JSON.stringify(next)); } catch { /* private mode */ }
  };

  return (
    <div className="mb-4 space-y-2">
      {visible.map((n) => {
        const maintenance = n.kind === 'MAINTENANCE';
        const started = new Date(n.startsAt).getTime() <= Date.now();
        const Icon = maintenance ? Wrench : AlertTriangle;
        return (
          <div key={n.id} role="status"
            className={cn('flex items-start gap-3 rounded-cin-lg border px-4 py-3 text-sm font-semibold',
              maintenance ? 'border-cyan/30 bg-cyan-dim text-cyan'
                : n.impact === 'OUTAGE' ? 'border-rose/30 bg-rose/10 text-rose' : 'border-amber/30 bg-amber/10 text-amber')}>
            <Icon size={18} className="mt-0.5 shrink-0" aria-hidden />
            <p className="min-w-0 flex-1">
              <span className="font-extrabold">{n.title}</span>
              {maintenance && (
                <span className="font-medium"> · {started ? 'until' : 'planned for'} {formatDateTime(started && n.endsAt ? n.endsAt : n.startsAt)}</span>
              )}{' '}
              <Link href="/status" className="font-bold underline underline-offset-2">Details</Link>
            </p>
            <button onClick={() => dismiss(n.id)} aria-label="Hide this notice" className="opacity-70 hover:opacity-100">
              <X size={16} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
