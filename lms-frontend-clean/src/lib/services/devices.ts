import { http } from './http';

/** One active session ("device") — matches the backend's DeviceDtos.DeviceView. */
export interface DeviceView {
  id: string;
  label: string;
  ip: string | null;
  lastActiveAt: string;
}

export interface DeviceRemovalRequestView {
  id: string;
  userId: string;
  userEmail: string;
  userFullName: string;
  companyName: string | null;
  device: DeviceView;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  note: string | null;
  createdAt: string;
}

export interface DeviceSettings {
  maxDevicesPerUser: number;
}

/**
 * The two calls behind the "you're signed in on too many devices" login
 * recovery flow. These run BEFORE the user has any session — the `token`
 * (from the 409 the login attempt returned) is what makes them safe: it's
 * only issued after a real password check, is single-use, and short-lived.
 */
export const deviceRequestApi = {
  context: (token: string) =>
    http<DeviceView[]>(`/auth/device-requests/context?token=${encodeURIComponent(token)}`),
  create: (token: string, deviceId: string, note?: string) =>
    http<void>('/auth/device-requests', { method: 'POST', body: JSON.stringify({ token, deviceId, note }) }),
};

/** Admin: the queue of pending device-removal requests, and direct per-user device management. */
export const deviceAdminApi = {
  pending: () => http<DeviceRemovalRequestView[]>('/device-requests'),
  approve: (id: string) => http<void>(`/device-requests/${encodeURIComponent(id)}/approve`, { method: 'POST' }),
  reject: (id: string) => http<void>(`/device-requests/${encodeURIComponent(id)}/reject`, { method: 'POST' }),
  devicesForUser: (userId: string) => http<DeviceView[]>(`/users/${encodeURIComponent(userId)}/devices`),
  revokeDevice: (userId: string, deviceId: string) =>
    http<void>(`/users/${encodeURIComponent(userId)}/devices/${encodeURIComponent(deviceId)}`, { method: 'DELETE' }),
};

export const settingsApi = {
  get: () => http<DeviceSettings>('/settings'),
  update: (maxDevicesPerUser: number) =>
    http<DeviceSettings>('/settings', { method: 'PUT', body: JSON.stringify({ maxDevicesPerUser }) }),
};
