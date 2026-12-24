import { type NextAuthOptions } from 'next-auth';
import type { JWT } from 'next-auth/jwt';
import { cookies, headers } from 'next/headers';
import GoogleProvider from 'next-auth/providers/google';
import AzureADProvider from 'next-auth/providers/azure-ad';
import CredentialsProvider from 'next-auth/providers/credentials';
import type { UserRole } from '@/types';
import {
  DEVICE_ID_COOKIE, SERVER_UNAVAILABLE_MESSAGE, SESSION_REVOKED_HEADER, encodeMfaChallenge, encodeMfaError, encodeSessionLimit, encodeSignInNotice, encodeThrottled,
} from '@/lib/deviceSession';

/**
 * Server-side base URL for the Spring Boot backend. authOptions and the BFF
 * proxy run on the server (inside the frontend container in Docker), so they
 * must reach the backend over the internal network — NOT the browser-facing
 * NEXT_PUBLIC_API_URL (which is localhost:8081 on the host).
 */
const BACKEND_URL =
  process.env.BACKEND_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8081';

/**
 * Sign-in calls reach the backend from this server, so tell it about the real
 * browser: its device id (the `lms_did` cookie), User-Agent and IP. The backend
 * uses them to name the device and to apply the device limit.
 */
async function clientContext(): Promise<{ deviceId: string | undefined; headers: Record<string, string> }> {
  const out: Record<string, string> = { 'Content-Type': 'application/json' };
  // Proves to the backend that single sign-on calls come from this server.
  if (process.env.INTERNAL_API_KEY) out['X-Internal-Key'] = process.env.INTERNAL_API_KEY;
  let deviceId: string | undefined;
  try {
    const h = await headers();
    const ua = h.get('user-agent');
    if (ua) out['X-Client-User-Agent'] = ua;
    const ip = h.get('x-forwarded-for') ?? h.get('x-real-ip');
    if (ip) out['X-Forwarded-For'] = ip;
    deviceId = (await cookies()).get(DEVICE_ID_COOKIE)?.value;
  } catch {
    /* Outside a request scope (shouldn't happen for auth routes): send what we have. */
  }
  return { deviceId, headers: out };
}

/**
 * The backend access token lives ~1h while the NextAuth session lasts 30 days.
 * Without this, an idle-but-signed-in user keeps sending an expired Bearer token
 * to the BFF proxy → every backend call 401s → data pages that don't handle the
 * error hang forever (this was the admin Quizzes "Loading…" bug). We rotate the
 * backend token with the long-lived refresh token before it expires.
 */
async function refreshBackendToken(token: JWT): Promise<JWT> {
  if (!token.refreshToken) return { ...token, error: 'NoRefreshToken' };
  try {
    const res = await fetch(`${BACKEND_URL}/auth/refresh`, {
      method: 'POST',
      headers: (await clientContext()).headers,
      body: JSON.stringify({ refreshToken: token.refreshToken }),
    });
    if (!res.ok) {
      // The device session ended (another device took its slot, an admin signed it
      // out…): remember why so the client can sign out and explain it.
      const revoked = res.headers.get(SESSION_REVOKED_HEADER);
      return { ...token, error: revoked ? `SessionRevoked:${revoked}` : 'RefreshAccessTokenError' };
    }
    const data = await res.json(); // AuthResultResponse
    return {
      ...token,
      accessToken: data.accessToken,
      refreshToken: data.refreshToken ?? token.refreshToken,
      accessTokenExpires: Date.now() + (data.expiresIn ?? 3600) * 1000,
      error: undefined,
    };
  } catch {
    return { ...token, error: 'RefreshAccessTokenError' };
  }
}

function configured(...values: (string | undefined)[]): boolean {
  // The .env.example placeholders ("your-google-client-id…") don't count as set up.
  return values.every((v) => !!v && !v.startsWith('your-'));
}

/**
 * Google / Microsoft sign-in is switched off for this site: the sign-in page shows only
 * email + password, and NextAuth registers no OAuth provider. To turn it back on, set this
 * to true and fill GOOGLE_* / MICROSOFT_* (and INTERNAL_API_KEY) in the environment.
 */
const SSO_ENABLED = false;

/**
 * Single sign-on providers that are fully set up on this server: client id and secret,
 * plus the INTERNAL_API_KEY the backend needs to trust the sign-on. Only these are
 * registered with NextAuth and offered on the sign-in page.
 */
export const OAUTH_PROVIDERS = {
  google: SSO_ENABLED && configured(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET, process.env.INTERNAL_API_KEY),
  microsoft: SSO_ENABLED && configured(process.env.MICROSOFT_CLIENT_ID, process.env.MICROSOFT_CLIENT_SECRET, process.env.INTERNAL_API_KEY),
};

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: 'Email & Password',
      credentials: {
        email: { label: 'Email', type: 'text' },
        password: { label: 'Password', type: 'password' },
        /** Comma-separated session ids the user confirmed to sign out after reaching the device limit. */
        evictSessionIds: { label: 'Sign out devices', type: 'text' },
        /**
         * 'false' when "Keep me signed in" is unticked: the sign-in then ends when the browser
         * closes (middleware, BROWSER_SESSION_COOKIE) and at the latest after 12 hours (backend).
         */
        rememberMe: { label: 'Keep me signed in', type: 'text' },
        /** Admin two-factor step: the challenge from the password step, and the code or a recovery code. */
        mfaToken: { label: 'Sign-in step', type: 'text' },
        code: { label: 'Authenticator code', type: 'text' },
        recoveryCode: { label: 'Recovery code', type: 'text' },
      },
      async authorize(credentials) {
        const mfaToken = credentials?.mfaToken?.trim();
        const email = credentials?.email?.trim();
        const password = credentials?.password;
        if (!mfaToken && (!email || !password)) return null;

        const { deviceId, headers: h } = await clientContext();
        const evictSessionIds = (credentials?.evictSessionIds ?? '').split(',').map((s) => s.trim()).filter(Boolean);
        const rememberMe = credentials?.rememberMe !== 'false';

        let res: Response;
        try {
          res = mfaToken
            // Admin sign-in, step 2: the challenge plus the authenticator code or a recovery code
            // (no code when it already passed, e.g. the retry after choosing devices to sign out).
            ? await fetch(`${BACKEND_URL}/auth/login/mfa`, {
              method: 'POST',
              headers: h,
              body: JSON.stringify({
                mfaToken,
                code: credentials?.code || undefined,
                recoveryCode: credentials?.recoveryCode || undefined,
                deviceId, evictSessionIds, rememberMe, confirmDeviceSignOut: true,
              }),
            })
            : await fetch(`${BACKEND_URL}/auth/login`, {
              method: 'POST',
              headers: h,
              // confirmDeviceSignOut: at a "sign out the oldest" limit, the sign-in page shows which
              // devices will be signed out and asks first, instead of the oldest going unseen.
              body: JSON.stringify({ email, password, deviceId, evictSessionIds, rememberMe, confirmDeviceSignOut: true }),
            });
        } catch {
          throw new Error(encodeSignInNotice(SERVER_UNAVAILABLE_MESSAGE));
        }
        if (!res.ok) {
          const body = await res.json().catch(() => null);
          if (body?.code === 'MFA_MISCONFIGURED' && body.message) throw new Error(encodeSignInNotice(body.message));
          if (body?.code === 'MFA_CHALLENGE_INVALID') throw new Error(encodeMfaError('EXPIRED', body.message));
          if (body?.code === 'MFA_CODE_INVALID') throw new Error(encodeMfaError('CODE', body.message));
          if (res.status >= 500) throw new Error(encodeSignInNotice(SERVER_UNAVAILABLE_MESSAGE));
          if (res.status === 401) {
            // Right password, unusable account (deactivated, not set up, company off).
            if (body?.code === 'ACCOUNT_UNAVAILABLE' && body.message) {
              throw new Error(encodeSignInNotice(body.message));
            }
            return null;
          }
          if (res.status === 409 && body?.code === 'SESSION_LIMIT_REACHED') {
            // Device limit: hand the devices (and, for SIGN_OUT_OLDEST, which would go) to the sign-in page.
            throw new Error(encodeSessionLimit({
              message: body.message,
              mode: body.mode === 'BLOCK_NEW' ? 'BLOCK_NEW' : 'SIGN_OUT_OLDEST',
              maxDevices: body.maxDevices,
              devices: body.devices ?? [],
              signOutCount: body.signOutCount ?? 0,
              suggestedSessionIds: body.suggestedSessionIds ?? [],
            }));
          }
          if (res.status === 429) {
            throw new Error(encodeThrottled(body?.message ?? 'Too many failed sign-in attempts. Try again later.'));
          }
          return null;
        }

        // AuthResultResponse: { user, accessToken, refreshToken, expiresIn } — or, for an admin's
        // password step, { mfa, mfaToken, otpauthUri?, secret? } with no tokens yet.
        const data = await res.json().catch(() => null);
        if (data?.mfa === 'VERIFY' || data?.mfa === 'ENROLL') {
          throw new Error(encodeMfaChallenge({
            mode: data.mfa, mfaToken: data.mfaToken, otpauthUri: data.otpauthUri, secret: data.secret,
          }));
        }
        const u = data?.user;
        if (!u) return null;

        return {
          id: u.id,
          name: u.fullName,
          email: u.email,
          image: u.avatarUrl ?? null,
          role: u.role as UserRole,
          companyId: u.companyId,
          department: u.department,
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          expiresIn: data.expiresIn,
          rememberMe,
        };
      },
    }),
    ...(OAUTH_PROVIDERS.google ? [GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      authorization: {
        params: {
          prompt: 'consent',
          access_type: 'offline',
          response_type: 'code',
        },
      },
    })] : []),
    ...(OAUTH_PROVIDERS.microsoft ? [AzureADProvider({
      clientId: process.env.MICROSOFT_CLIENT_ID!,
      clientSecret: process.env.MICROSOFT_CLIENT_SECRET!,
      tenantId: process.env.MICROSOFT_TENANT_ID ?? 'common',
    })] : []),
  ],

  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider === 'credentials') {
        return true;
      }
      // Gate only (checkOnly): registration, approval and the device limit are
      // checked here; the session itself is opened once, in jwt() below.
      try {
        const { deviceId, headers: h } = await clientContext();
        const res = await fetch(
          `${BACKEND_URL}/auth/oauth-callback`,
          {
            method: 'POST',
            headers: h,
            body: JSON.stringify({
              email: user.email,
              name: user.name,
              image: user.image,
              provider: account?.provider,
              providerAccountId: account?.providerAccountId,
              deviceId,
              checkOnly: true,
            }),
          }
        );

        if (!res.ok) {
          const body = await res.json().catch(() => null);
          if (body?.code === 'SESSION_LIMIT_REACHED') return '/auth/login?error=SessionLimitOAuth';
          return body?.code === 'AWAITING_APPROVAL' ? '/auth/pending-approval' : '/auth/not-registered';
        }

        return true;
      } catch {
        // Backend unreachable: never let a single sign-on through unchecked.
        return false;
      }
    },

    async jwt({ token, user, account, trigger, session }) {
      // Profile page changed the photo: useSession().update({ image }).
      if (trigger === 'update' && session && 'image' in session) {
        const image = (session as { image?: unknown }).image;
        token.picture = typeof image === 'string' ? image : null;
        return token;
      }
      // Initial credentials sign-in: authorize() already returned the backend
      // tokens + profile.
      if (account?.provider === 'credentials' && user) {
        token.userId = user.id;
        token.role = user.role;
        token.companyId = user.companyId;
        token.department = user.department;
        token.accessToken = (user as { accessToken?: string }).accessToken;
        token.refreshToken = (user as { refreshToken?: string }).refreshToken;
        token.accessTokenExpires =
          Date.now() + ((user as { expiresIn?: number }).expiresIn ?? 3600) * 1000;
        token.provider = 'credentials';
        token.rememberMe = (user as { rememberMe?: boolean }).rememberMe !== false;
        token.error = undefined;
        return token;
      }
      // Initial OAuth sign-in: exchange the verified identity for a backend
      // session (JWT) so the BFF proxy can authorize OAuth users too.
      if (account && user) {
        try {
          const { deviceId, headers: h } = await clientContext();
          const res = await fetch(`${BACKEND_URL}/auth/oauth-callback`, {
            method: 'POST',
            headers: h,
            body: JSON.stringify({
              email: user.email,
              name: user.name,
              image: (user as { image?: string }).image,
              provider: account.provider,
              providerAccountId: account.providerAccountId,
              deviceId,
            }),
          });
          if (res.ok) {
            const data = await res.json(); // AuthResultResponse
            token.userId = data.user.id;
            token.role = data.user.role as UserRole;
            token.companyId = data.user.companyId;
            token.department = data.user.department;
            token.accessToken = data.accessToken;
            token.refreshToken = data.refreshToken;
            token.accessTokenExpires = Date.now() + (data.expiresIn ?? 3600) * 1000;
            token.error = undefined;
          }
        } catch {
          /* Leave the token without backend access; signIn() gates registration. */
        }
        token.provider = account.provider;
        return token;
      }
      // The device session already ended: don't keep retrying the refresh.
      if (typeof token.error === 'string' && token.error.startsWith('SessionRevoked:')) {
        return token;
      }
      // Subsequent requests: keep the backend access token fresh. Refresh a
      // minute before it lapses so BFF calls never carry an expired token.
      if (
        token.accessToken &&
        typeof token.accessTokenExpires === 'number' &&
        Date.now() < token.accessTokenExpires - 60_000
      ) {
        return token;
      }
      return refreshBackendToken(token);
    },

    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.userId as string;
        session.user.role = token.role as UserRole;
        session.user.companyId = token.companyId as string;
        session.user.department = token.department as string;
        session.user.provider = token.provider as string;
      }
      // The backend tokens stay out of the session: it is also served to the browser
      // (/api/auth/session). Server Components read them from the cookie (lib/server/api).
      // Lets the client notice a dead backend session and sign out (SessionGuard).
      session.error = token.error;
      return session;
    },

    async redirect({ url, baseUrl }) {
      if (url.startsWith('/')) return `${baseUrl}${url}`;
      if (url.startsWith(baseUrl)) return url;
      return baseUrl;
    },
  },

  events: {
    // End the device session on the backend too; otherwise its refresh token
    // would stay valid (and keep using a device slot) until it expires.
    async signOut({ token }) {
      if (!token?.refreshToken) return;
      try {
        await fetch(`${BACKEND_URL}/auth/logout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: token.refreshToken }),
        });
      } catch {
        /* Best effort: the session still expires on its own. */
      }
    },
  },

  pages: {
    signIn: '/auth/login',
    error: '/auth/error',
    newUser: '/auth/not-registered',
  },

  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60,
  },

  secret: process.env.NEXTAUTH_SECRET,

  debug: process.env.NODE_ENV === 'development',
};
