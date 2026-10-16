import { http } from './http';

/** Employee seats (SeatController): HR's limit and packages; admin management. */

export interface SeatUsage {
  companyId: string;
  companyName: string;
  baseLimit: number;
  /** True when the base is set for this company rather than the platform default. */
  customBase: boolean;
  extraSeats: number;
  limit: number;
  used: number;
  remaining: number;
  percent: number;
}

export interface SeatPackage {
  id: string;
  name: string;
  seats: number;
  priceLabel?: string | null;
  description?: string | null;
  active: boolean;
  sortOrder: number;
}

export type SeatRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export interface SeatRequest {
  id: string;
  companyId: string;
  companyName: string;
  packageId?: string | null;
  packageName: string;
  seats: number;
  priceLabel?: string | null;
  note?: string | null;
  status: SeatRequestStatus;
  requestedByName: string;
  createdAt: string;
  decidedByName?: string | null;
  decidedAt?: string | null;
  decisionNote?: string | null;
  usage?: SeatUsage | null;
}

export interface SeatGrant {
  id: string;
  packageName: string;
  seats: number;
  note?: string | null;
  grantedByName: string;
  createdAt: string;
  fromRequest: boolean;
}

export interface MySeats { usage: SeatUsage; packages: SeatPackage[]; requests: SeatRequest[]; grants: SeatGrant[] }
export interface CompanySeats { usage: SeatUsage; grants: SeatGrant[]; requests: SeatRequest[] }
export interface SeatOverview {
  defaultLimit: number;
  companies: SeatUsage[];
  pending: SeatRequest[];
  recent: SeatRequest[];
  packages: SeatPackage[];
}

export interface SeatPackageInput {
  name: string;
  seats: number;
  priceLabel?: string;
  description?: string;
  active: boolean;
  sortOrder: number;
}

/** Fired when seats change (a request sent or decided), so badges and cards refresh. */
export const SEATS_EVENT = 'lms:seats';
export function refreshSeats() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SEATS_EVENT));
}

/** The backend's error code when HR is over the limit. */
export const SEAT_LIMIT_CODE = 'SEAT_LIMIT_REACHED';

const json = (body: unknown) => ({ body: JSON.stringify(body) });

export const seatApi = {
  // HR
  mine: () => http<MySeats>('/seats/mine'),
  request: (packageId: string, note?: string) =>
    http<SeatRequest>('/seats/requests', { method: 'POST', ...json({ packageId, note }) }),
  cancel: (id: string) => http<SeatRequest>(`/seats/requests/${id}/cancel`, { method: 'POST' }),

  // Admin
  overview: () => http<SeatOverview>('/seats'),
  pendingCount: async () => (await http<{ count: number }>('/seats/requests/pending-count')).count,
  approve: (id: string, note?: string) => http<SeatRequest>(`/seats/requests/${id}/approve`, { method: 'POST', ...json({ note }) }),
  reject: (id: string, note?: string) => http<SeatRequest>(`/seats/requests/${id}/reject`, { method: 'POST', ...json({ note }) }),
  company: (companyId: string) => http<CompanySeats>(`/seats/companies/${companyId}`),
  setCompanyLimit: (companyId: string, limit: number | null) =>
    http<CompanySeats>(`/seats/companies/${companyId}/limit`, { method: 'PUT', ...json({ limit }) }),
  grant: (companyId: string, input: { packageId?: string; seats?: number; note?: string }) =>
    http<CompanySeats>(`/seats/companies/${companyId}/grants`, { method: 'POST', ...json(input) }),
  removeGrant: (grantId: string) => http<CompanySeats>(`/seats/grants/${grantId}`, { method: 'DELETE' }),
  setDefaultLimit: async (limit: number) =>
    (await http<{ limit: number }>('/seats/default-limit', { method: 'PUT', ...json({ limit }) })).limit,
  createPackage: (input: SeatPackageInput) => http<SeatPackage>('/seats/packages', { method: 'POST', ...json(input) }),
  updatePackage: (id: string, input: SeatPackageInput) =>
    http<SeatPackage>(`/seats/packages/${id}`, { method: 'PUT', ...json(input) }),
  deletePackage: (id: string) => http<void>(`/seats/packages/${id}`, { method: 'DELETE' }),
};
