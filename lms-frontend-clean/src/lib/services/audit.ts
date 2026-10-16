import { API_BASE } from './client';
import { http } from './http';

/** The HR activity log (AuditController, admin only). */

export type AuditCategory = 'EMPLOYEES' | 'ACCESS_REQUESTS' | 'SCHEDULES' | 'DEVICES' | 'BROADCASTS' | 'SEATS' | 'ACCOUNT';

export const AUDIT_PAGE_SIZE = 25;

export interface AuditEntry {
  id: string;
  occurredAt: string;
  actor: { id?: string | null; name: string; email: string; role: string };
  companyId?: string | null;
  companyName?: string | null;
  category: AuditCategory;
  action: string;
  actionLabel: string;
  target?: { type: string; id?: string | null; label?: string | null } | null;
  summary: string;
  changes: { field: string; from?: string | null; to?: string | null }[];
  items: string[];
  ip?: string | null;
  device?: string | null;
}

export interface AuditPage { items: AuditEntry[]; page: number; size: number; total: number }

export interface AuditSummary {
  last24h: number;
  last7d: number;
  last30d: number;
  byCategory7d: Record<AuditCategory, number>;
  topActors30d: { id?: string | null; name: string; companyName?: string | null; count: number; lastAt: string }[];
  actors: { id: string; name: string; companyName?: string | null }[];
  actions: { action: string; label: string; category: AuditCategory }[];
}

export interface AuditQuery {
  companyId?: string;
  actorId?: string;
  category?: AuditCategory;
  action?: string;
  targetId?: string;
  from?: string;
  to?: string;
  q?: string;
  page?: number;
  size?: number;
}

export function auditQueryString(query: AuditQuery): string {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
  });
  const s = params.toString();
  return s ? `?${s}` : '';
}

/** When this admin last opened the HR activity page (per browser), for the "new" badge. */
const LAST_SEEN_KEY = 'lms:hr-activity-seen';
export const AUDIT_BADGE_EVENT = 'lms:hr-activity-badge';

export function auditLastSeen(): string | null {
  try { return window.localStorage.getItem(LAST_SEEN_KEY); } catch { return null; }
}

export function markAuditSeen(at: string) {
  try { window.localStorage.setItem(LAST_SEEN_KEY, at); } catch { /* storage off: badge just stays */ }
  window.dispatchEvent(new Event(AUDIT_BADGE_EVENT));
}

export const auditApi = {
  list: (query: AuditQuery) => http<AuditPage>(`/audit/hr${auditQueryString(query)}`),
  summary: () => http<AuditSummary>('/audit/hr/summary'),
  countSince: async (since: string) =>
    (await http<{ count: number }>(`/audit/hr/count?since=${encodeURIComponent(since)}`)).count,
  /** A download link for the filtered log as CSV. */
  exportUrl: (query: AuditQuery) => {
    const { page: _page, size: _size, ...filters } = query;
    return `${API_BASE}/audit/hr/export${auditQueryString(filters)}`;
  },
};
