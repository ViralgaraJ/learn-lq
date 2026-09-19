import { type NextAuthOptions } from 'next-auth';
import type { JWT } from 'next-auth/jwt';
import GoogleProvider from 'next-auth/providers/google';
import AzureADProvider from 'next-auth/providers/azure-ad';
import CredentialsProvider from 'next-auth/providers/credentials';
import type { UserRole } from '@/types';

/**
 * Server-side base URL for the Spring Boot backend. authOptions and the BFF
 * proxy run on the server (inside the frontend container in Docker), so they
 * must reach the backend over the internal network — NOT the browser-facing
 * NEXT_PUBLIC_API_URL (which is localhost:8081 on the host).
 */
const BACKEND_URL =
  process.env.BACKEND_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8081';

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
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: token.refreshToken }),
    });
    if (!res.ok) return { ...token, error: 'RefreshAccessTokenError' };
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

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: 'Email & Password',
      credentials: {
        email: { label: 'Email', type: 'text' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        const email = credentials?.email?.trim();
        const password = credentials?.password;
        if (!email || !password) return null;

        try {
          const res = await fetch(`${BACKEND_URL}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password }),
          });
          if (!res.ok) {
            // Surfaces as `result.error` from next-auth's signIn(); LoginForm
            // looks for this exact prefix to switch into the "pick a device to
            // sign out" recovery flow instead of the generic error message.
            // NextAuth only lets an Error's `message` cross this boundary, so
            // the actual device list is fetched separately (by this token) —
            // see /auth/device-requests/context.
            if (res.status === 409) {
              const body = await res.json().catch(() => null);
              if (body?.code === 'DEVICE_LIMIT_EXCEEDED' && body?.requestToken) {
                throw new Error(`DEVICE_LIMIT:${body.requestToken}`);
              }
            }
            return null;
          }

          // AuthResultResponse: { user, accessToken, refreshToken, expiresIn }
          const data = await res.json();
          const u = data.user;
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
          };
        } catch (err) {
          // Let the intentional device-limit signal (thrown above) reach
          // next-auth; only swallow genuine network/parse failures.
          if (err instanceof Error && err.message.startsWith('DEVICE_LIMIT:')) {
            throw err;
          }
          return null;
        }
      },
    }),
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      authorization: {
        params: {
          prompt: 'consent',
          access_type: 'offline',
          response_type: 'code',
        },
      },
    }),
    AzureADProvider({
      clientId: process.env.MICROSOFT_CLIENT_ID!,
      clientSecret: process.env.MICROSOFT_CLIENT_SECRET!,
      tenantId: process.env.MICROSOFT_TENANT_ID ?? 'common',
    }),
  ],

  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider === 'credentials') {
        return true;
      }
      try {
        const res = await fetch(
          `${BACKEND_URL}/auth/oauth-callback`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: user.email,
              name: user.name,
              image: user.image,
              provider: account?.provider,
              providerAccountId: account?.providerAccountId,
            }),
          }
        );

        if (!res.ok) {
          return '/auth/not-registered';
        }

        return true;
      } catch {
        if (process.env.NODE_ENV === 'development') return true;
        return false;
      }
    },

    async jwt({ token, user, account }) {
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
        return token;
      }
      // Initial OAuth sign-in: exchange the verified identity for a backend
      // session (JWT) so the BFF proxy can authorize OAuth users too.
      if (account && user) {
        try {
          const res = await fetch(`${BACKEND_URL}/auth/oauth-callback`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: user.email,
              name: user.name,
              image: (user as { image?: string }).image,
              provider: account.provider,
              providerAccountId: account.providerAccountId,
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
          }
        } catch {
          /* Leave the token without backend access; signIn() gates registration. */
        }
        token.provider = account.provider;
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
      // Exposed so React Server Components can call auth-protected backend
      // endpoints directly (server-side) via getServerSession.
      session.accessToken = token.accessToken;
      return session;
    },

    async redirect({ url, baseUrl }) {
      if (url.startsWith('/')) return `${baseUrl}${url}`;
      if (url.startsWith(baseUrl)) return url;
      return baseUrl;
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
