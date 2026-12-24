/**
 * Shared bits of the device-session feature, safe to import from both server
 * and client code.
 *
 * The browser keeps a stable random id in the `lms_did` cookie. The backend uses
 * it to recognise "the same browser signing in again" (its old session is
 * replaced) versus "a new device" (which counts against the device limit).
 */
export const DEVICE_ID_COOKIE = 'lms_did';

/**
 * Browser-session marker (no Max-Age, so the browser drops it when it closes). Set at
 * every sign-in; a sign-in without "Keep me signed in" ends once it's gone (middleware).
 * It holds no secret: removing it only signs this browser out.
 */
export const BROWSER_SESSION_COOKIE = 'lms_bs';

/** Session-end reason used when the browser was closed after a sign-in without "Keep me signed in". */
export const BROWSER_CLOSED_REASON = 'BROWSER_CLOSED';

/**
 * Marks a request the app makes on its own (liveness ping, notification polling) rather
 * than because the user did something. The middleware doesn't refresh the sign-in for
 * these, so an open tab nobody touches can still time out.
 */
export const BACKGROUND_REQUEST_HEADER = 'x-background-request';

/** Init for a background request (see BACKGROUND_REQUEST_HEADER). */
export const backgroundRequest = (): RequestInit => ({ headers: { [BACKGROUND_REQUEST_HEADER]: '1' } });

/** Header the backend sets on a 401 when the device session ended (value = reason). */
export const SESSION_REVOKED_HEADER = 'x-session-revoked';

/** Where every "your session ended" path lands; it signs out and shows the reason on the login page. */
export function sessionEndedUrl(reason: string | null | undefined): string {
  return `/auth/session-ended?reason=${encodeURIComponent(reason || 'EXPIRED')}`;
}

/** Login-page explanation for each backend SessionRevokeReason. */
export const SESSION_END_MESSAGES: Record<string, string> = {
  LIMIT_EVICTED: 'You were signed out because your account was signed in on another device.',
  SIGNED_OUT_ELSEWHERE: 'This device was signed out from another device.',
  ADMIN: 'An administrator signed this device out.',
  PASSWORD_CHANGED: 'Your password was changed. Sign in with your new password.',
  ACCOUNT_CHANGED: 'Your account was updated. Please sign in again.',
  REUSE_DETECTED: 'For your security we signed you out. Please sign in again.',
  REPLACED: 'You signed in again on this browser, so the older sign-in ended.',
  BROWSER_CLOSED: 'You were signed out because the browser was closed. Tick "Keep me signed in" to stay signed in.',
  LOGOUT: 'You have been signed out.',
  EXPIRED: 'Your session expired. Please sign in again.',
};

/** Client only: the browser's device id, created on first use (kept for 2 years). */
export function ensureDeviceId(): string {
  const existing = document.cookie.split('; ').find((c) => c.startsWith(`${DEVICE_ID_COOKIE}=`));
  if (existing) return decodeURIComponent(existing.split('=')[1]);
  const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  document.cookie = `${DEVICE_ID_COOKIE}=${encodeURIComponent(id)}; Path=/; Max-Age=${60 * 60 * 24 * 730}; SameSite=Lax`;
  return id;
}

/** Client only: start this browser session's marker (see BROWSER_SESSION_COOKIE). */
export function markBrowserSession(): void {
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${BROWSER_SESSION_COOKIE}=1; Path=/; SameSite=Lax${secure}`;
}

/** A device listed on the sign-in page when a sign-in reaches the device limit. */
export interface LimitDevice {
  id: string;
  deviceLabel: string;
  ip: string | null;
  lastSeenAt: string;
}

/**
 * The device limit was reached. BLOCK_NEW: refused, the devices are only listed.
 * SIGN_OUT_OLDEST: the user confirms which `signOutCount` devices to sign out; the
 * least recently used (`suggestedSessionIds`) are preselected.
 */
export interface SessionLimitPayload {
  message: string;
  mode: 'SIGN_OUT_OLDEST' | 'BLOCK_NEW';
  maxDevices: number;
  devices: LimitDevice[];
  signOutCount: number;
  suggestedSessionIds: string[];
}

/**
 * NextAuth only passes an error *string* back from authorize(), so the device
 * list for the sign-in page travels inside it with this prefix.
 */
export const SESSION_LIMIT_ERROR_PREFIX = 'SESSION_LIMIT:';

export function encodeSessionLimit(payload: SessionLimitPayload): string {
  return SESSION_LIMIT_ERROR_PREFIX + JSON.stringify(payload);
}

const THROTTLED_ERROR_PREFIX = 'SIGNIN_THROTTLED:';

/** Too many wrong passwords: the backend's message travels through NextAuth's error string. */
export function encodeThrottled(message: string): string {
  return THROTTLED_ERROR_PREFIX + message;
}

export function decodeThrottled(error: string | null | undefined): string | null {
  return error?.startsWith(THROTTLED_ERROR_PREFIX) ? error.slice(THROTTLED_ERROR_PREFIX.length) : null;
}

const NOTICE_ERROR_PREFIX = 'SIGNIN_NOTICE:';

/**
 * A sign-in failure that isn't about the password: the account or its company is
 * deactivated (the backend only says so after a correct password), or the server
 * can't be reached. Shown to the user as-is.
 */
export function encodeSignInNotice(message: string): string {
  return NOTICE_ERROR_PREFIX + message;
}

export function decodeSignInNotice(error: string | null | undefined): string | null {
  return error?.startsWith(NOTICE_ERROR_PREFIX) ? error.slice(NOTICE_ERROR_PREFIX.length) : null;
}

export const SERVER_UNAVAILABLE_MESSAGE = "We can't reach the server right now. Please try again in a few minutes.";

export function decodeSessionLimit(error: string | null | undefined): SessionLimitPayload | null {
  if (!error?.startsWith(SESSION_LIMIT_ERROR_PREFIX)) return null;
  try {
    return JSON.parse(error.slice(SESSION_LIMIT_ERROR_PREFIX.length));
  } catch {
    return null;
  }
}

/**
 * Admin two-factor sign-in. The password step answers with a challenge (VERIFY: ask for the
 * code; ENROLL: first setup, with the QR link and the key) that travels through NextAuth's
 * error string like the device limit does.
 */
export type MfaChallengePayload = {
  mode: 'VERIFY' | 'ENROLL';
  mfaToken: string;
  otpauthUri?: string;
  secret?: string;
};

const MFA_CHALLENGE_PREFIX = 'MFA_CHALLENGE:';

export function encodeMfaChallenge(payload: MfaChallengePayload): string {
  return MFA_CHALLENGE_PREFIX + JSON.stringify(payload);
}

export function decodeMfaChallenge(error: string | null | undefined): MfaChallengePayload | null {
  if (!error?.startsWith(MFA_CHALLENGE_PREFIX)) return null;
  try {
    const p = JSON.parse(error.slice(MFA_CHALLENGE_PREFIX.length));
    if ((p?.mode !== 'VERIFY' && p?.mode !== 'ENROLL') || typeof p.mfaToken !== 'string') return null;
    return p as MfaChallengePayload;
  } catch {
    return null;
  }
}

/** CODE: wrong code, stay on the code step. EXPIRED: the challenge is gone, start again. */
export type MfaErrorKind = 'CODE' | 'EXPIRED';

const MFA_ERROR_PREFIX = 'MFA_ERROR:';

export function encodeMfaError(kind: MfaErrorKind, message: string): string {
  return `${MFA_ERROR_PREFIX}${kind}:${message}`;
}

export function decodeMfaError(error: string | null | undefined): { kind: MfaErrorKind; message: string } | null {
  if (!error?.startsWith(MFA_ERROR_PREFIX)) return null;
  const rest = error.slice(MFA_ERROR_PREFIX.length);
  const i = rest.indexOf(':');
  const kind = rest.slice(0, i);
  if (i < 0 || (kind !== 'CODE' && kind !== 'EXPIRED')) return null;
  return { kind, message: rest.slice(i + 1) };
}
