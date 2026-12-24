import type { User, UserRole, UserStatus } from '@/types';
import { http } from './http';

export interface NewUserInput {
  fullName: string;
  email: string;
  role: UserRole;
  department?: string;
  /** The company this user belongs to (required — Admin picks it). */
  companyId: string;
}

export interface UpdateUserInput {
  role?: UserRole;
  status?: UserStatus;
  department?: string;
  fullName?: string;
  email?: string;
  /** Moves the user to another company (department is reset unless sent too). */
  companyId?: string;
  /** False = never email this person (demo / test accounts). */
  emailEnabled?: boolean;
}

export type UserTab = 'ALL' | 'ACTIVE' | 'PENDING' | 'INACTIVE' | 'REQUESTS';
export type UserSort = 'NEWEST' | 'NAME' | 'ACTIVE';

/** Filters for one page of the admin Users table. "ALL" and blank values are left out. */
export interface UserPageQuery {
  q?: string;
  tab?: UserTab;
  role?: UserRole | 'ALL';
  companyId?: string;
  sort?: UserSort;
  /** 0-based. */
  page: number;
  size: number;
}

/** One page of users plus platform-wide counts per tab and per role. */
export interface UserPage {
  items: User[];
  page: number;
  size: number;
  total: number;
  counts: Record<UserTab, number>;
  roles: Record<UserRole, number>;
}

export function userPageQueryString(query: UserPageQuery): string {
  const params = new URLSearchParams();
  const q = query.q?.trim();
  if (q) params.set('q', q);
  if (query.tab && query.tab !== 'ALL') params.set('tab', query.tab);
  if (query.role && query.role !== 'ALL') params.set('role', query.role);
  if (query.companyId && query.companyId !== 'ALL') params.set('companyId', query.companyId);
  if (query.sort) params.set('sort', query.sort);
  params.set('page', String(query.page));
  params.set('size', String(query.size));
  return `?${params.toString()}`;
}

/**
 * Admin user management (all roles) — backend /users. The UserResponse mirrors
 * the frontend User type.
 */
export interface UserApi {
  list(companyId?: string): Promise<User[]>;
  /** One page of the admin Users table; filters, search and sort run on the server. */
  page(query: UserPageQuery): Promise<UserPage>;
  create(input: NewUserInput): Promise<User>;
  update(id: string, input: UpdateUserInput): Promise<User>;
  /** Emails a fresh set-password link to an invited account. */
  resendInvite(id: string): Promise<void>;
  /** Permanently deletes the account and its learning data. */
  remove(id: string): Promise<void>;
}

export const userApi: UserApi = {
  list: (companyId) => http<User[]>(`/users${companyId ? `?companyId=${encodeURIComponent(companyId)}` : ''}`),
  page: (query) => http<UserPage>(`/users/page${userPageQueryString(query)}`),
  create: (input) => http<User>('/users', { method: 'POST', body: JSON.stringify(input) }),
  update: (id, input) => http<User>(`/users/${id}`, { method: 'PUT', body: JSON.stringify(input) }),
  resendInvite: (id) => http<void>(`/users/${id}/resend-invite`, { method: 'POST' }),
  remove: (id) => http<void>(`/users/${id}`, { method: 'DELETE' }),
};
