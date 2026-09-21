import { http } from './http';

/** A self-registered account waiting for an admin / HR decision. */
export interface AccessRequest {
  id: string;
  companyId: string | null;
  companyName: string | null;
  email: string;
  fullName: string;
  department: string | null;
  createdAt: string;
}

/** Pending "Request Access" accounts. Admin sees every company; HR only their own. */
export const accessRequestApi = {
  list: () => http<AccessRequest[]>('/access-requests'),
  count: async () => (await http<{ count: number }>('/access-requests/count')).count,
  approve: (id: string) => http<AccessRequest>(`/access-requests/${id}/approve`, { method: 'POST' }),
  reject: (id: string) => http<AccessRequest>(`/access-requests/${id}/reject`, { method: 'POST' }),
};
