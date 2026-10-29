import { backgroundRequest } from '@/lib/deviceSession';
import {
  SEED_BROADCASTS, type Audience, type Broadcast, type BroadcastInput, type BroadcastRevision, type DeadlineAlert,
} from '@/data/notifications';
import { USE_HTTP } from './client';
import { http } from './http';
import { genId, readJSON, writeJSON } from './local';

const KEY = 'lms:broadcasts';

function all(): Broadcast[] {
  return readJSON<Broadcast[]>(KEY, SEED_BROADCASTS);
}

export interface NotificationApi {
  /** {@code background}: a poll, not a user action (see BACKGROUND_REQUEST_HEADER). */
  listBroadcasts(opts?: { background?: boolean }): Promise<Broadcast[]>;
  createBroadcast(input: BroadcastInput): Promise<Broadcast>;
  /** HR / admin: announcements they manage, with reach and how many have seen each (withdrawn ones too). */
  listSent(companyId?: string): Promise<Broadcast[]>;
  /** Rewords an announcement; who it's for can't change once sent. */
  updateBroadcast(id: string, input: Pick<BroadcastInput, 'title' | 'message'>): Promise<Broadcast>;
  /** Hides it from its readers; it's kept with its history. */
  withdrawBroadcast(id: string): Promise<void>;
  /** Earlier versions of an announcement, the most recently replaced first. */
  revisions(id: string): Promise<BroadcastRevision[]>;
  /** The current user has opened these announcements. */
  markRead(ids: string[]): Promise<void>;
  /** Admin: whether the server can send email. */
  emailEnabled(): Promise<boolean>;
  /** Admin: how many active accounts this audience/company would reach. */
  reach(audience: Audience, companyId?: string): Promise<number>;
  /**
   * Deadline alerts for the caller (employee=own, HR=company, admin=all/filter), most
   * urgent first. HR / admin lists are capped (500 unless {@code limit} says otherwise).
   */
  listAlerts(companyId?: string, limit?: number, opts?: { background?: boolean }): Promise<DeadlineAlert[]>;
  /** The most urgent alerts plus totals for all of them (for large companies). */
  pageAlerts(companyId?: string, limit?: number): Promise<AlertPage>;
  /** HR / admin: overdue and due-soon totals with the worst departments or companies. */
  alertSummary(opts?: { background?: boolean }): Promise<AlertSummary>;
}

export interface AlertGroup {
  id: string;
  name: string;
  overdueLessons: number;
  overdueEmployees: number;
}

/** Totals behind the HR / admin bell: a couple of summary items a day, not one per lesson. */
export interface AlertSummary {
  /** The day the counts are for (yyyy-mm-dd). */
  asOf: string;
  overdueLessons: number;
  overdueEmployees: number;
  /** Lessons that became overdue today. */
  newlyOverdueLessons: number;
  dueSoonLessons: number;
  dueSoonEmployees: number;
  dueSoonDays: number;
  groupedBy: 'department' | 'company';
  /** Most employees overdue first, at most five. */
  topGroups: AlertGroup[];
}

export interface AlertPage {
  items: DeadlineAlert[];
  /** Every alert in scope, of which {@code items} are the most urgent. */
  total: number;
  overdue: number;
  dueSoon: number;
}

function alertQuery(companyId?: string, limit?: number): string {
  const q = new URLSearchParams();
  if (companyId) q.set('companyId', companyId);
  if (limit) q.set('limit', String(limit));
  const s = q.toString();
  return s ? `?${s}` : '';
}

const local: NotificationApi = {
  async listBroadcasts() {
    return [...all()].sort((a, b) => b.sentAt.localeCompare(a.sentAt));
  },
  async createBroadcast(input) {
    const broadcast: Broadcast = {
      ...input,
      id: genId('bc'),
      sentAt: new Date().toISOString(),
    };
    writeJSON(KEY, [broadcast, ...all()]);
    return broadcast;
  },
  async listSent() {
    return [...all()].sort((a, b) => b.sentAt.localeCompare(a.sentAt)).map((b) => ({ ...b, canManage: true }));
  },
  async updateBroadcast(id, input) {
    const next = all().map((b) => (b.id === id ? { ...b, ...input, editedAt: new Date().toISOString() } : b));
    writeJSON(KEY, next);
    return next.find((b) => b.id === id)!;
  },
  async withdrawBroadcast(id) {
    writeJSON(KEY, all().map((b) => (b.id === id ? { ...b, withdrawnAt: new Date().toISOString() } : b)));
  },
  async revisions() {
    return [];
  },
  async markRead() {},
  async reach() {
    return 0;
  },
  async emailEnabled() {
    return false;
  },
  async listAlerts() {
    return [];
  },
  async pageAlerts() {
    return { items: [], total: 0, overdue: 0, dueSoon: 0 };
  },
  async alertSummary() {
    return {
      asOf: new Date().toISOString().slice(0, 10), overdueLessons: 0, overdueEmployees: 0, newlyOverdueLessons: 0,
      dueSoonLessons: 0, dueSoonEmployees: 0, dueSoonDays: 3, groupedBy: 'department', topGroups: [],
    };
  },
};

const remote: NotificationApi = {
  listBroadcasts: (opts) => http<Broadcast[]>('/notifications/broadcasts', opts?.background ? backgroundRequest() : undefined),
  createBroadcast: ({ companyId, ...body }) =>
    http<Broadcast>(`/notifications/broadcasts${companyId ? `?companyId=${encodeURIComponent(companyId)}` : ''}`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  listSent: (companyId) =>
    http<Broadcast[]>(`/notifications/broadcasts/sent${companyId ? `?companyId=${encodeURIComponent(companyId)}` : ''}`),
  updateBroadcast: (id, input) =>
    http<Broadcast>(`/notifications/broadcasts/${id}`, { method: 'PUT', body: JSON.stringify(input) }),
  withdrawBroadcast: (id) => http<void>(`/notifications/broadcasts/${id}`, { method: 'DELETE' }),
  revisions: (id) => http<BroadcastRevision[]>(`/notifications/broadcasts/${id}/revisions`),
  markRead: (ids) =>
    http<void>('/notifications/broadcasts/read', { method: 'POST', body: JSON.stringify({ ids }), ...backgroundRequest() }),
  emailEnabled: () => http<boolean>('/notifications/broadcasts/email-enabled'),
  reach: (audience, companyId) =>
    http<number>(`/notifications/broadcasts/reach?audience=${audience}${companyId ? `&companyId=${encodeURIComponent(companyId)}` : ''}`),
  listAlerts: (companyId, limit, opts) =>
    http<DeadlineAlert[]>(`/notifications/alerts${alertQuery(companyId, limit)}`, opts?.background ? backgroundRequest() : undefined),
  pageAlerts: (companyId, limit) => http<AlertPage>(`/notifications/alerts/page${alertQuery(companyId, limit)}`),
  alertSummary: (opts) =>
    http<AlertSummary>('/notifications/alerts/summary', opts?.background ? backgroundRequest() : undefined),
};

export const notificationApi: NotificationApi = USE_HTTP ? remote : local;
