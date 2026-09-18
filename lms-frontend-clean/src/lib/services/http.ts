import { API_BASE } from './client';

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
  constructor(public status: number, message: string) {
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
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      message = body?.message ?? message;
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, message);
  }

  if (res.status === 204) return undefined as T;
  // Some endpoints return 200 with an empty body (e.g. an unset schedule).
  const text = await res.text();
  if (!text) return undefined as T;
  const json = JSON.parse(text);
  // Unwrap { data } envelope if the backend uses it.
  return (json && typeof json === 'object' && 'data' in json ? json.data : json) as T;
}
