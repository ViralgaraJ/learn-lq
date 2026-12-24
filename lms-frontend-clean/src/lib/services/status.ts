import { http } from './http';

/** The public status page and the admin notices behind it (StatusController). */

export type StatusState = 'OPERATIONAL' | 'MAINTENANCE' | 'DEGRADED' | 'OUTAGE';
export type NoticeKind = 'INCIDENT' | 'MAINTENANCE';
export type NoticeImpact = 'DEGRADED' | 'OUTAGE';

export interface StatusNoticeUpdate {
  message: string;
  resolved: boolean;
  createdAt: string;
}

export interface StatusNotice {
  id: string;
  kind: NoticeKind;
  /** Incidents only. */
  impact?: NoticeImpact | null;
  title: string;
  message: string;
  startsAt: string;
  /** Maintenance only: the planned end. */
  endsAt?: string | null;
  /** When it was resolved or the maintenance ended; absent while open. */
  endedAt?: string | null;
  /** Maintenance announced 48 hours ahead: not counted against uptime. */
  excludedFromSla: boolean;
  createdAt: string;
  updates: StatusNoticeUpdate[];
}

export interface UptimeDay {
  date: string;
  /** Absent before monitoring started. */
  percent?: number | null;
  downMinutes: number;
}

export interface PublicStatus {
  overall: StatusState;
  generatedAt: string;
  components: { name: string; status: StatusState }[];
  uptime: {
    target: number;
    last30Days?: number | null;
    last90Days?: number | null;
    monitoringSince?: string | null;
    days: UptimeDay[];
  };
  active: StatusNotice[];
  upcoming: StatusNotice[];
  recent: StatusNotice[];
}

export interface NewStatusNotice {
  kind: NoticeKind;
  impact?: NoticeImpact;
  title: string;
  message: string;
  /** ISO instants; an incident starts now when omitted. */
  startsAt?: string;
  endsAt?: string;
}

export const STATUS_LIMITS = { title: 140, message: 2000 } as const;

export const STATE_LABEL: Record<StatusState, string> = {
  OPERATIONAL: 'All systems operational',
  MAINTENANCE: 'Scheduled maintenance in progress',
  DEGRADED: 'Some services are affected',
  OUTAGE: 'Service outage',
};

export const COMPONENT_LABEL: Record<StatusState, string> = {
  OPERATIONAL: 'Operational',
  MAINTENANCE: 'Maintenance',
  DEGRADED: 'Degraded',
  OUTAGE: 'Down',
};

const json = (body: unknown) => ({ body: JSON.stringify(body) });

export const statusApi = {
  /** Public, no sign-in. */
  current: () => http<PublicStatus>('/public/status'),
  list: () => http<StatusNotice[]>('/status-notices'),
  create: (input: NewStatusNotice) => http<StatusNotice>('/status-notices', { method: 'POST', ...json(input) }),
  addUpdate: (id: string, message: string, resolve: boolean) =>
    http<StatusNotice>(`/status-notices/${id}/updates`, { method: 'POST', ...json({ message, resolve }) }),
  remove: (id: string) => http<void>(`/status-notices/${id}`, { method: 'DELETE' }),
};

/** "99.97%", rounded down so a day with any downtime never reads 100%. */
export function formatPercent(p: number | null | undefined): string {
  if (p === null || p === undefined) return 'No data';
  const floored = Math.floor(p * 100) / 100;
  return `${Number(floored.toFixed(2))}%`;
}

/** Against the 99.5% SLA target. */
export function uptimeTone(p: number | null | undefined, target = 99.5): 'good' | 'warn' | 'bad' | 'none' {
  if (p === null || p === undefined) return 'none';
  if (p >= target) return 'good';
  if (p >= 99) return 'warn';
  return 'bad';
}

export function formatDowntime(minutes: number): string {
  if (minutes <= 0) return 'No downtime';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} down`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min down` : `${h} h down`;
}

const BANNER_AHEAD_MS = 48 * 60 * 60 * 1000;

/** What the dashboards' banner shows: everything open now, and maintenance starting within two days. */
export function bannerNotices(status: Pick<PublicStatus, 'active' | 'upcoming'> | null, now: Date = new Date()): StatusNotice[] {
  if (!status) return [];
  const soon = status.upcoming.filter((n) => new Date(n.startsAt).getTime() - now.getTime() <= BANNER_AHEAD_MS);
  return [...status.active, ...soon];
}

/** Maintenance starting at least 48 hours from now is left out of the uptime figures (the SLA). */
export function announcedInTime(startsAt: string, now: Date = new Date()): boolean {
  const t = new Date(startsAt).getTime();
  return Number.isFinite(t) && t - now.getTime() >= BANNER_AHEAD_MS;
}
