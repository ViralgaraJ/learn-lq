import { backgroundRequest } from '@/lib/deviceSession';
import { http } from './http';

/** One signed-in device (GET /sessions/me, /sessions/users/{id}). */
export interface DeviceSession {
  id: string;
  deviceLabel: string;
  ip: string | null;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  /** True for the device making the request. */
  current: boolean;
}

export interface SessionEvent {
  type: 'LOGIN' | 'LOGIN_BLOCKED' | 'LOGOUT' | 'REVOKED' | 'REUSE_DETECTED';
  detail: string | null;
  deviceLabel: string | null;
  ip: string | null;
  actorName: string | null;
  createdAt: string;
}

export type SessionLimitMode = 'SIGN_OUT_OLDEST' | 'BLOCK_NEW';

export interface EffectivePolicy {
  /** 0 = unlimited. */
  maxDevices: number;
  limitMode: SessionLimitMode;
  lifetimeHours: number;
  maxDevicesSource: 'platform' | 'company' | 'user';
}

export interface UserSessions {
  userId: string;
  fullName: string;
  role: string;
  maxDevicesOverride: number | null;
  policy: EffectivePolicy;
  sessions: DeviceSession[];
  events: SessionEvent[];
}

/** Platform-wide device policy (0 devices = unlimited). */
export interface PlatformSessionPolicy {
  employeeMaxDevices: number;
  hrMaxDevices: number;
  adminMaxDevices: number;
  limitMode: SessionLimitMode;
  lifetimeHours: number;
}

/** A company's overrides; null = use the platform value. */
export interface CompanySessionPolicy {
  employeeMaxDevices: number | null;
  hrMaxDevices: number | null;
  limitMode: SessionLimitMode | null;
}

export interface CompanySessionPolicyResponse {
  companyId: string;
  overrides: CompanySessionPolicy;
  platform: PlatformSessionPolicy;
}

export const sessionApi = {
  mine: () => http<DeviceSession[]>('/sessions/me'),
  /** Liveness ping; a signed-out device gets a 401 that http() turns into a sign-out. */
  ping: () => http<void>('/sessions/me/ping', backgroundRequest()),
  signOutMine: (sessionId: string) => http<void>(`/sessions/me/${sessionId}`, { method: 'DELETE' }),
  signOutOthers: () => http<{ signedOut: number }>('/sessions/me/sign-out-others', { method: 'POST' }),

  forUser: (userId: string) => http<UserSessions>(`/sessions/users/${userId}`),
  signOutUserSession: (userId: string, sessionId: string) =>
    http<void>(`/sessions/users/${userId}/${sessionId}`, { method: 'DELETE' }),
  signOutAllForUser: (userId: string) => http<{ signedOut: number }>(`/sessions/users/${userId}`, { method: 'DELETE' }),
  setDeviceLimit: (userId: string, maxDevicesOverride: number | null) =>
    http<UserSessions>(`/sessions/users/${userId}/device-limit`, {
      method: 'PUT',
      body: JSON.stringify({ maxDevicesOverride }),
    }),

  platformPolicy: () => http<PlatformSessionPolicy>('/sessions/policy'),
  updatePlatformPolicy: (p: PlatformSessionPolicy) =>
    http<PlatformSessionPolicy>('/sessions/policy', { method: 'PUT', body: JSON.stringify(p) }),
  companyPolicy: (companyId: string) => http<CompanySessionPolicyResponse>(`/sessions/policy/companies/${companyId}`),
  updateCompanyPolicy: (companyId: string, p: CompanySessionPolicy) =>
    http<CompanySessionPolicyResponse>(`/sessions/policy/companies/${companyId}`, {
      method: 'PUT',
      body: JSON.stringify(p),
    }),
};
