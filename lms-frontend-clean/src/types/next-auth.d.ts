import type { DefaultSession, DefaultUser } from 'next-auth';
import type { DefaultJWT } from 'next-auth/jwt';
import type { UserRole } from '@/types';

declare module 'next-auth' {
  interface Session {
    accessToken?: string;
    /** Set when the backend session is gone, e.g. "SessionRevoked:LIMIT_EVICTED". */
    error?: string;
    user: {
      id: string;
      role: UserRole;
      companyId: string;
      department?: string;
      provider?: string;
    } & DefaultSession['user'];
  }

  interface User extends DefaultUser {
    role?: UserRole;
    companyId?: string;
    department?: string;
    accessToken?: string;
    refreshToken?: string;
    /** Backend access-token lifetime in seconds (from AuthResultResponse). */
    expiresIn?: number;
    /** "Keep me signed in" on the sign-in form. */
    rememberMe?: boolean;
  }
}

declare module 'next-auth/jwt' {
  interface JWT extends DefaultJWT {
    userId?: string;
    role?: UserRole;
    companyId?: string;
    department?: string;
    provider?: string;
    accessToken?: string;
    refreshToken?: string;
    /** Epoch millis when the backend access token expires. */
    accessTokenExpires?: number;
    /**
     * false = "Keep me signed in" was unticked: the sign-in ends when the browser closes.
     * Missing (single sign-on, older sessions) counts as kept signed in.
     */
    rememberMe?: boolean;
    /** Set when a silent refresh failed (session should re-authenticate). */
    error?: string;
  }
}
