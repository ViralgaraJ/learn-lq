import { SEED_BROADCASTS, type Audience, type Broadcast, type BroadcastInput, type DeadlineAlert } from '@/data/notifications';
import { USE_HTTP } from './client';
import { http } from './http';
import { genId, readJSON, writeJSON } from './local';

const KEY = 'lms:broadcasts';

function all(): Broadcast[] {
  return readJSON<Broadcast[]>(KEY, SEED_BROADCASTS);
}

export interface NotificationApi {
  listBroadcasts(): Promise<Broadcast[]>;
  createBroadcast(input: BroadcastInput): Promise<Broadcast>;
  updateBroadcast(id: string, input: Pick<BroadcastInput, 'title' | 'message' | 'audience'>): Promise<Broadcast>;
  removeBroadcast(id: string): Promise<void>;
  /** Admin: whether the server can send email. */
  emailEnabled(): Promise<boolean>;
  /** Admin: how many active accounts this audience/company would reach. */
  reach(audience: Audience, companyId?: string): Promise<number>;
  /** Deadline alerts for the caller (employee=own, HR=company, admin=all/filter). */
  listAlerts(companyId?: string): Promise<DeadlineAlert[]>;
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
};

const remote: NotificationApi = {
  listBroadcasts: () => http<Broadcast[]>('/notifications/broadcasts'),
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
  listAlerts: (companyId) =>
    http<DeadlineAlert[]>(`/notifications/alerts${companyId ? `?companyId=${encodeURIComponent(companyId)}` : ''}`),
};

export const notificationApi: NotificationApi = USE_HTTP ? remote : local;
