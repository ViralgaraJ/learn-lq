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

/**
 * Admin user management (all roles) — backend /users. The UserResponse mirrors
 * the frontend User type.
 */
export interface UserApi {
  list(companyId?: string): Promise<User[]>;
  create(input: NewUserInput): Promise<User>;
  update(id: string, input: UpdateUserInput): Promise<User>;
  /** Emails a fresh set-password link to an invited account. */
  resendInvite(id: string): Promise<void>;
  /** Permanently deletes the account and its learning data. */
  remove(id: string): Promise<void>;
}

export const userApi: UserApi = {
  list: (companyId) => http<User[]>(`/users${companyId ? `?companyId=${encodeURIComponent(companyId)}` : ''}`),
  create: (input) => http<User>('/users', { method: 'POST', body: JSON.stringify(input) }),
  update: (id, input) => http<User>(`/users/${id}`, { method: 'PUT', body: JSON.stringify(input) }),
  resendInvite: (id) => http<void>(`/users/${id}/resend-invite`, { method: 'POST' }),
  remove: (id) => http<void>(`/users/${id}`, { method: 'DELETE' }),
};
