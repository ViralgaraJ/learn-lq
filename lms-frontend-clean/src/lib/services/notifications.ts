import { SEED_BROADCASTS, type Broadcast, type BroadcastInput, type DeadlineAlert } from '@/data/notifications';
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
  async listAlerts() {
    return [];
  },
};

const remote: NotificationApi = {
  listBroadcasts: () => http<Broadcast[]>('/notifications/broadcasts'),
  createBroadcast: (input) =>
    http<Broadcast>('/notifications/broadcasts', { method: 'POST', body: JSON.stringify(input) }),
  listAlerts: (companyId) =>
    http<DeadlineAlert[]>(`/notifications/alerts${companyId ? `?companyId=${encodeURIComponent(companyId)}` : ''}`),
};

export const notificationApi: NotificationApi = USE_HTTP ? remote : local;
