'use client';

import { Suspense, useEffect } from 'react';
import { signOut } from 'next-auth/react';
import { useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';

/**
 * Landing spot for every "this device's session ended" path (API 401, server
 * fetch, SessionGuard). Clears the local NextAuth session, then shows the reason
 * on the sign-in page.
 */
export default function SessionEndedPage() {
  return (
    <Suspense fallback={<SigningOut />}>
      <SignOutWithReason />
    </Suspense>
  );
}

function SignOutWithReason() {
  const params = useSearchParams();
  const reason = params.get('reason') ?? 'EXPIRED';

  useEffect(() => {
    signOut({ callbackUrl: `/auth/login?reason=${encodeURIComponent(reason)}` });
  }, [reason]);

  return <SigningOut />;
}

function SigningOut() {
  return (
    <main className="relative z-10 flex min-h-screen items-center justify-center p-6 text-text">
      <p className="flex items-center gap-2 text-sm font-semibold text-text2">
        <Loader2 size={16} className="animate-spin" /> Signing you out…
      </p>
    </main>
  );
}
