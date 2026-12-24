import { ApiError } from '@/lib/services/http';

/**
 * Mirrors the backend PasswordPolicy (same messages) so people see a problem before
 * submitting. The common-password list is checked only on the server; its rejection
 * comes back as an ApiError with code WEAK_PASSWORD.
 */
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 64;
const MAX_BYTES = 72; // bcrypt's limit
const MIN_EMAIL_NAME = 4;

/** The first rule a new password breaks, as a message for the user, or null when it's fine. */
export function passwordProblem(password: string, email?: string | null): string | null {
  if (password.length < PASSWORD_MIN) return `Password must be at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX) return `Password must be at most ${PASSWORD_MAX} characters.`;
  // Sinhala/Tamil letters take 3 bytes each, so this can trip well under 64 characters.
  if (new TextEncoder().encode(password).length > MAX_BYTES) return 'Password is too long. Try a shorter one.';
  const name = (email ?? '').split('@')[0].trim().toLowerCase();
  if (name.length >= MIN_EMAIL_NAME && password.toLowerCase().includes(name)) {
    return 'Password must not contain your email address.';
  }
  return null;
}

/** The server's message when it refused the password itself; otherwise `fallback`. */
export function describePasswordError(err: unknown, fallback: string): string {
  return err instanceof ApiError && err.code === 'WEAK_PASSWORD' ? err.message : fallback;
}
