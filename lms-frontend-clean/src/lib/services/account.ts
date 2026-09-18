import { http } from './http';

/**
 * Unauthenticated account flows (invite acceptance + password reset). These hit
 * the backend `/auth/**` endpoints (permitAll) through the same-origin BFF proxy.
 */
export interface AcceptInviteResult {
  user: { id: string; email: string; role: string };
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export const accountApi = {
  /** Set the first password for an invited account; returns the user (for sign-in). */
  acceptInvite: (token: string, password: string) =>
    http<AcceptInviteResult>('/auth/invite/accept', {
      method: 'POST',
      body: JSON.stringify({ token, password }),
    }),

  /** Request a password-reset email. Always resolves (no account enumeration). */
  requestPasswordReset: (email: string) =>
    http<void>('/auth/password/reset-request', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  /** Complete a password reset with the emailed token. */
  resetPassword: (token: string, password: string) =>
    http<void>('/auth/password/reset', {
      method: 'POST',
      body: JSON.stringify({ token, password }),
    }),
};
