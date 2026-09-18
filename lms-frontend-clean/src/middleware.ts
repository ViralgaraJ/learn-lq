import { withAuth } from 'next-auth/middleware';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import type { UserRole } from '@/types';

// Role → allowed path prefixes
const ROLE_PATHS: Record<UserRole, string[]> = {
  ADMIN: ['/dashboard/admin', '/dashboard'],
  HR: ['/dashboard/hr', '/dashboard'],
  EMPLOYEE: ['/dashboard/employee', '/dashboard'],
};

// Role → default redirect after login
const ROLE_HOME: Record<UserRole, string> = {
  ADMIN: '/dashboard/admin',
  HR: '/dashboard/hr',
  EMPLOYEE: '/dashboard/employee',
};

export default withAuth(
  function middleware(req: NextRequest & { nextauth: { token: any } }) {
    const { pathname } = req.nextUrl;
    const token = req.nextauth.token;

    if (!token) return NextResponse.redirect(new URL('/auth/login', req.url));

    const role = token.role as UserRole;

    // Root redirect
    if (pathname === '/' || pathname === '/dashboard') {
      return NextResponse.redirect(new URL(ROLE_HOME[role] ?? '/auth/login', req.url));
    }

    // Role-based access control
    if (pathname.startsWith('/dashboard')) {
      const allowed = ROLE_PATHS[role] ?? [];
      const isAllowed = allowed.some((p) => pathname.startsWith(p));

      if (!isAllowed) {
        return NextResponse.redirect(new URL(ROLE_HOME[role], req.url));
      }
    }

    return NextResponse.next();
  },
  {
    callbacks: {
      authorized: ({ token }) => !!token,
    },
  }
);

export const config = {
  matcher: [
    '/dashboard/:path*',
    '/((?!auth|api|_next/static|_next/image|favicon.ico|public).*)',
  ],
};
