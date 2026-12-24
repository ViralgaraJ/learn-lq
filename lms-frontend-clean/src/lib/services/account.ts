import { API_BASE } from './client';
import { ApiError, http } from './http';

/**
 * Unauthenticated account flows (invite acceptance + password reset). These hit
 * the backend `/auth/**` endpoints (permitAll) through the same-origin BFF proxy.
 */
export interface AcceptInviteResult {
  user: { id: string; email: string; role: string };
  /** Null: accepting an invite opens no session; the form signs in right after. */
  accessToken: string | null;
  refreshToken: string | null;
  expiresIn: number;
}

export const accountApi = {
  /** Admin first-time two-factor setup: confirm the app's code; returns the 10 recovery codes once. */
  confirmMfaEnrollment: (mfaToken: string, code: string) =>
    http<{ recoveryCodes: string[] }>('/auth/mfa/enroll/confirm', {
      method: 'POST',
      body: JSON.stringify({ mfaToken, code }),
    }),
  /** The signed-in admin's two-factor status. */
  mfaStatus: () => http<{ enabled: boolean; enabledAt: string | null; recoveryCodesLeft: number }>('/auth/mfa/status'),
  /** New recovery codes (the old ones stop working): current password plus an app code. */
  regenerateRecoveryCodes: (currentPassword: string, code: string) =>
    http<{ recoveryCodes: string[] }>('/auth/mfa/recovery-codes', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, code }),
    }),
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

/** Your own profile photo. Returns the new avatar URL (a backend path, see `photoUrl`). */
export const profilePhotoApi = {
  async upload(image: Blob): Promise<string> {
    const form = new FormData();
    form.append('file', image, 'photo');
    // Multipart: let the browser set the boundary; the proxy streams it through.
    const res = await fetch(`${API_BASE}/profile-photos/me`, { method: 'PUT', body: form });
    if (!res.ok) {
      let message = `Upload failed (${res.status})`;
      try { message = (await res.json())?.message ?? message; } catch { /* non-JSON */ }
      throw new ApiError(res.status, message);
    }
    return (await res.json()).avatarUrl as string;
  },
  remove: () => http<void>('/profile-photos/me', { method: 'DELETE' }),
};
