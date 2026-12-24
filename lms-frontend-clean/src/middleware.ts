import { withAuth } from 'next-auth/middleware';
import { encode } from 'next-auth/jwt';
import type { JWT } from 'next-auth/jwt';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import type { UserRole } from '@/types';
import {
  BACKGROUND_REQUEST_HEADER, BROWSER_CLOSED_REASON, BROWSER_SESSION_COOKIE, SESSION_REVOKED_HEADER, sessionEndedUrl,
} from '@/lib/deviceSession';

// Role → its own dashboard area. A bare '/dashboard' prefix must never be listed: it would
// match every area and let any role open another role's pages.
const ROLE_PATHS: Record<UserRole, string[]> = {
  ADMIN: ['/dashboard/admin'],
  HR: ['/dashboard/hr'],
  EMPLOYEE: ['/dashboard/employee'],
};

// Role → default redirect after login
const ROLE_HOME: Record<UserRole, string> = {
  ADMIN: '/dashboard/admin',
  HR: '/dashboard/hr',
  EMPLOYEE: '/dashboard/employee',
};

// ─── Backend token refresh ───────────────────────────────────────────────────
//
// The backend access token lives ~1h but the NextAuth session lasts 30 days.
// Refreshing it inside NextAuth's jwt() callback is not enough: server
// components and route handlers can't persist the rotated token back to the
// cookie, so the browser keeps an expired token (every BFF call → 403) and the
// already-used refresh token. Middleware is the one place that can both refresh
// AND write the cookie, and it runs before pages and the BFF proxy, so both
// see the fresh token on the same request.

const SESSION_MAX_AGE = 30 * 24 * 60 * 60;
const REFRESH_MARGIN_MS = 60_000;
const CHUNK_SIZE = 3800;
const SECURE = (process.env.NEXTAUTH_URL ?? '').startsWith('https://');
const COOKIE = `${SECURE ? '__Secure-' : ''}next-auth.session-token`;

function backendUrl(): string {
  return process.env.BACKEND_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8081';
}

type RefreshOutcome =
  | { kind: 'ok'; token: JWT; cookies: { name: string; value: string }[] }
  | { kind: 'rejected'; reason: string | null } // refresh token no longer valid: sign in again (reason: why the device session ended)
  | { kind: 'unavailable' }; // backend unreachable / transient: keep the current session

// Refresh tokens rotate, so parallel requests carrying the same (old) token must
// share one refresh. Results are kept briefly for requests that still hold the
// old cookie while the browser is storing the new one.
const inflight = new Map<string, { at: number; promise: Promise<RefreshOutcome> }>();

function needsRefresh(token: JWT | null): token is JWT {
  return (
    !!token?.refreshToken &&
    typeof token.accessTokenExpires === 'number' &&
    Date.now() >= token.accessTokenExpires - REFRESH_MARGIN_MS
  );
}

async function doRefresh(token: JWT, client: Record<string, string>): Promise<RefreshOutcome> {
  try {
    const res = await fetch(`${backendUrl()}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...client },
      body: JSON.stringify({ refreshToken: token.refreshToken }),
      cache: 'no-store',
    });
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      return { kind: 'rejected', reason: res.headers.get('x-session-revoked') };
    }
    if (!res.ok) return { kind: 'unavailable' };
    const data = await res.json();
    const next: JWT = {
      ...token,
      accessToken: data.accessToken,
      refreshToken: data.refreshToken ?? token.refreshToken,
      accessTokenExpires: Date.now() + (data.expiresIn ?? 3600) * 1000,
      error: undefined,
    };
    const encoded = await encode({ token: next, secret: process.env.NEXTAUTH_SECRET!, maxAge: SESSION_MAX_AGE });
    const cookies: { name: string; value: string }[] = [];
    if (encoded.length <= CHUNK_SIZE) {
      cookies.push({ name: COOKIE, value: encoded });
    } else {
      for (let i = 0; i * CHUNK_SIZE < encoded.length; i++) {
        cookies.push({ name: `${COOKIE}.${i}`, value: encoded.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE) });
      }
    }
    return { kind: 'ok', token: next, cookies };
  } catch {
    return { kind: 'unavailable' };
  }
}

/** The browser's User-Agent and IP, so the backend can label a device it moves into a session. */
function clientHeaders(req: NextRequest): Record<string, string> {
  const out: Record<string, string> = {};
  const ua = req.headers.get('user-agent');
  if (ua) out['X-Client-User-Agent'] = ua;
  // Caddy, in front of this server, always sets X-Forwarded-For to the real client.
  const ip = req.headers.get('x-forwarded-for');
  if (ip) out['X-Forwarded-For'] = ip;
  return out;
}

function refreshSession(token: JWT, client: Record<string, string>): Promise<RefreshOutcome> {
  const key = String(token.refreshToken);
  const now = Date.now();
  inflight.forEach((v, k) => { if (now - v.at > 120_000) inflight.delete(k); });
  const existing = inflight.get(key);
  if (existing) return existing.promise;
  const promise = doRefresh(token, client);
  inflight.set(key, { at: now, promise });
  // Don't cache failures: a later request should be free to retry.
  promise.then((r) => { if (r.kind !== 'ok') inflight.delete(key); });
  return promise;
}

/** The request's Cookie header with the session cookie(s) swapped for the refreshed ones. */
function cookieHeaderWith(req: NextRequest, fresh: { name: string; value: string }[]): string {
  const kept = req.cookies.getAll().filter((c) => c.name !== COOKIE && !c.name.startsWith(`${COOKIE}.`));
  return [...kept, ...fresh].map((c) => `${c.name}=${c.value}`).join('; ');
}

function writeSessionCookies(req: NextRequest, res: NextResponse, fresh: { name: string; value: string }[]) {
  const opts = { httpOnly: true, sameSite: 'lax' as const, path: '/', secure: SECURE, maxAge: SESSION_MAX_AGE };
  const names = new Set(fresh.map((c) => c.name));
  fresh.forEach((c) => res.cookies.set(c.name, c.value, opts));
  // Drop leftover chunks from a previous (larger) cookie.
  req.cookies.getAll()
    .filter((c) => (c.name === COOKIE || c.name.startsWith(`${COOKIE}.`)) && !names.has(c.name))
    .forEach((c) => res.cookies.set(c.name, '', { ...opts, maxAge: 0 }));
}

function clearSession(req: NextRequest, res: NextResponse) {
  req.cookies.getAll()
    .filter((c) => c.name === COOKIE || c.name.startsWith(`${COOKIE}.`))
    .forEach((c) => res.cookies.set(c.name, '', { path: '/', maxAge: 0 }));
}

// ─── Middleware ──────────────────────────────────────────────────────────────

export default withAuth(
  async function middleware(req: NextRequest & { nextauth: { token: any } }) {
    const { pathname } = req.nextUrl;
    const isApi = pathname.startsWith('/api/backend');
    let token = req.nextauth.token as JWT | null;

    // Signed in without "Keep me signed in" and the browser has since been closed (its
    // session-only marker cookie is gone): end the sign-in. session-ended signs out, which
    // also ends the device session on the backend.
    if (token?.rememberMe === false && !req.cookies.has(BROWSER_SESSION_COOKIE)) {
      if (isApi) {
        return NextResponse.json({ message: 'Session ended' }, {
          status: 401, headers: { [SESSION_REVOKED_HEADER]: BROWSER_CLOSED_REASON },
        });
      }
      return NextResponse.redirect(new URL(sessionEndedUrl(BROWSER_CLOSED_REASON), req.url));
    }

    // Keep the backend token fresh (and persisted) before anything downstream runs.
    // Not for requests the page makes on its own (SessionGuard's ping, the bell's
    // polling): they aren't the user doing anything, and refreshing on them would keep
    // an untouched open tab signed in forever. With an expired token such a request
    // just gets a plain 401, which those callers ignore.
    const isBackground = req.headers.get(BACKGROUND_REQUEST_HEADER) === '1';
    let fresh: { name: string; value: string }[] | null = null;
    if (needsRefresh(token) && !isBackground) {
      const outcome = await refreshSession(token, clientHeaders(req));
      if (outcome.kind === 'ok') {
        token = outcome.token;
        fresh = outcome.cookies;
      } else if (outcome.kind === 'rejected' && !isApi) {
        // Refresh token expired/revoked: send the user to sign in instead of showing 403s,
        // saying why when the device session was ended (signed in elsewhere, admin…).
        const res = NextResponse.redirect(new URL(
          outcome.reason ? `/auth/login?reason=${encodeURIComponent(outcome.reason)}` : '/auth/login?expired=1', req.url));
        clearSession(req, res);
        return res;
      }
    }

    const proceed = (res?: NextResponse): NextResponse => {
      let out = res;
      if (!out) {
        if (fresh) {
          const headers = new Headers(req.headers);
          headers.set('cookie', cookieHeaderWith(req, fresh));
          out = NextResponse.next({ request: { headers } });
        } else {
          out = NextResponse.next();
        }
      }
      if (fresh) writeSessionCookies(req, out, fresh);
      return out;
    };

    // The BFF proxy authorises per request itself (some backend routes are public).
    if (isApi) return proceed();

    if (!token) return NextResponse.redirect(new URL('/auth/login', req.url));

    const role = token.role as UserRole;

    // Root redirect
    if (pathname === '/' || pathname === '/dashboard') {
      return proceed(NextResponse.redirect(new URL(ROLE_HOME[role] ?? '/auth/login', req.url)));
    }

    // Role-based access control
    if (pathname.startsWith('/dashboard')) {
      const allowed = ROLE_PATHS[role] ?? [];
      const isAllowed = allowed.some((p) => pathname === p || pathname.startsWith(`${p}/`));

      if (!isAllowed) {
        return proceed(NextResponse.redirect(new URL(ROLE_HOME[role], req.url)));
      }
    }

    return proceed();
  },
  {
    callbacks: {
      authorized: ({ token, req }) => req.nextUrl.pathname.startsWith('/api/backend') || !!token,
    },
  }
);

export const config = {
  matcher: [
    '/dashboard/:path*',
    '/api/backend/:path*',
    // /status, /sla, /privacy and /terms are public: they must open without signing in (and when sign-in is broken).
    '/((?!auth|status|sla|privacy|terms|api|_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|public).*)',
  ],
};
