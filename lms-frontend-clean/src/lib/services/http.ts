import { API_BASE } from './client';
import { SESSION_REVOKED_HEADER, sessionEndedUrl } from '@/lib/deviceSession';

/**
 * Thin fetch wrapper for the Spring Boot backend. Unwraps the
 * `ApiResponse<T>` envelope ({ data, success, message }) when present.
 * Used only when NEXT_PUBLIC_API_URL is set; otherwise the local adapters run.
 *
 * Auth: the backend is expected to accept the NextAuth session (cookie) or a
 * Bearer token. We send credentials so the session cookie rides along; add the
 * Bearer header here once the token strategy is finalized.
 */
export class ApiError extends Error {
  /** `code` is the backend's error code (e.g. SEAT_LIMIT_REACHED), when it sent one. */
  constructor(public status: number, message: string, public code?: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function http<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });

  if (!res.ok) {
    // This device's session was ended (signed in elsewhere, signed out by an admin…):
    // leave the page and explain why on the sign-in screen.
    const revoked = res.status === 401 ? res.headers.get(SESSION_REVOKED_HEADER) : null;
    if (revoked && typeof window !== 'undefined' && !window.location.pathname.startsWith('/auth/')) {
      window.location.assign(sessionEndedUrl(revoked));
    }
    let message = `Request failed (${res.status})`;
    let code: string | undefined;
    try {
      const body = await res.json();
      message = body?.message ?? message;
      code = typeof body?.code === 'string' ? body.code : undefined;
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, message, code);
  }

  if (res.status === 204) return undefined as T;
  // Some endpoints return 200 with an empty body (e.g. an unset schedule).
  const text = await res.text();
  if (!text) return undefined as T;
  const json = JSON.parse(text);
  // Unwrap { data } envelope if the backend uses it.
  return (json && typeof json === 'object' && 'data' in json ? json.data : json) as T;
}
