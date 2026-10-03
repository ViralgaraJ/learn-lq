import { backgroundRequest } from '@/lib/deviceSession';
import { SEED_BROADCASTS, type Audience, type Broadcast, type BroadcastInput, type DeadlineAlert } from '@/data/notifications';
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
  updateBroadcast(id: string, input: Pick<BroadcastInput, 'title' | 'message' | 'audience'>): Promise<Broadcast>;
  removeBroadcast(id: string): Promise<void>;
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
  async updateBroadcast(id, input) {
    const next = all().map((b) => (b.id === id ? { ...b, ...input } : b));
    writeJSON(KEY, next);
    return next.find((b) => b.id === id)!;
  },
  async removeBroadcast(id) {
    writeJSON(KEY, all().filter((b) => b.id !== id));
  },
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
};

const remote: NotificationApi = {
  listBroadcasts: (opts) => http<Broadcast[]>('/notifications/broadcasts', opts?.background ? backgroundRequest() : undefined),
  createBroadcast: ({ companyId, ...body }) =>
    http<Broadcast>(`/notifications/broadcasts${companyId ? `?companyId=${encodeURIComponent(companyId)}` : ''}`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateBroadcast: (id, input) =>
    http<Broadcast>(`/notifications/broadcasts/${id}`, { method: 'PUT', body: JSON.stringify(input) }),
  removeBroadcast: (id) => http<void>(`/notifications/broadcasts/${id}`, { method: 'DELETE' }),
  emailEnabled: () => http<boolean>('/notifications/broadcasts/email-enabled'),
  reach: (audience, companyId) =>
    http<number>(`/notifications/broadcasts/reach?audience=${audience}${companyId ? `&companyId=${encodeURIComponent(companyId)}` : ''}`),
  listAlerts: (companyId, limit, opts) =>
    http<DeadlineAlert[]>(`/notifications/alerts${alertQuery(companyId, limit)}`, opts?.background ? backgroundRequest() : undefined),
  pageAlerts: (companyId, limit) => http<AlertPage>(`/notifications/alerts/page${alertQuery(companyId, limit)}`),
};

export const notificationApi: NotificationApi = USE_HTTP ? remote : local;
