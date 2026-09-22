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

  /**
   * Self-service, from the logged-in Profile page — goes through the BFF proxy so the
   * caller's own Bearer token rides along. Revokes every session, so the frontend should
   * sign the user out right after this resolves.
   */
  changePassword: (currentPassword: string, newPassword: string) =>
    http<void>('/auth/me/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  /** Starts a self-service email change; a confirmation link is emailed to the new address. */
  requestEmailChange: (newEmail: string, currentPassword: string) =>
    http<void>('/auth/me/email/request', {
      method: 'POST',
      body: JSON.stringify({ newEmail, currentPassword }),
    }),

  /** Cancels an outstanding email-change request. */
  cancelPendingEmail: () => http<void>('/auth/me/email/pending', { method: 'DELETE' }),

  /** Completes an email change from the emailed link (may be opened in a different session). */
  confirmEmailChange: (token: string) =>
    http<void>('/auth/me/email/confirm', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),
};
