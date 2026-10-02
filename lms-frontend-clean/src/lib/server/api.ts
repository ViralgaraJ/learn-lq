// NOTE: server-only module. Import strictly from React Server Components — never
// from a 'use client' component (it decodes the session cookie on the server).
import { getToken } from 'next-auth/jwt';
import { cookies, headers as requestHeaders } from 'next/headers';
import { redirect } from 'next/navigation';

import { SESSION_REVOKED_HEADER, sessionEndedUrl } from '@/lib/deviceSession';

/**
 * Server-side data fetch for React Server Components. Reads the backend JWT from
 * the encrypted NextAuth cookie (never from the session, which the browser can read) and calls Spring Boot over the internal network. Client
 * components must NOT import this — they go through the BFF proxy (/api/backend).
 */
const BACKEND_URL =
  process.env.BACKEND_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8081';

/** The signed-in user's backend access token, decoded from the session cookie. */
async function accessToken(): Promise<string | undefined> {
  const token = await getToken({
    // getToken only reads cookies and headers from the request.
    req: { cookies: cookies(), headers: requestHeaders() } as unknown as Parameters<typeof getToken>[0]['req'],
    secret: process.env.NEXTAUTH_SECRET,
  });
  return token?.accessToken;
}

export async function serverGet<T>(path: string): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = await accessToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${BACKEND_URL}${path}`, { headers, cache: 'no-store' });
  const revoked = res.status === 401 ? res.headers.get(SESSION_REVOKED_HEADER) : null;
  if (revoked) redirect(sessionEndedUrl(revoked));
  if (!res.ok) {
    throw new Error(`Backend GET ${path} failed: ${res.status}`);
  }
  const text = await res.text();
  if (!text) return undefined as T;
  const json = JSON.parse(text);
  return (json && typeof json === 'object' && 'data' in json ? json.data : json) as T;
}

/** Like serverGet but returns null on 404/error instead of throwing. */
export async function serverGetOrNull<T>(path: string): Promise<T | null> {
  try {
    return await serverGet<T>(path);
  } catch (e) {
    // redirect() works by throwing; let the "session ended" redirect through.
    if (isRedirectError(e)) throw e;
    return null;
  }
}

function isRedirectError(e: unknown): boolean {
  return typeof e === 'object' && e !== null && 'digest' in e
    && typeof (e as { digest: unknown }).digest === 'string'
    && (e as { digest: string }).digest.startsWith('NEXT_REDIRECT');
}
