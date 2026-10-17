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
    const target = `/auth/login?reason=${encodeURIComponent(reason)}`;
    (async () => {
      // After the browser was closed its NextAuth CSRF cookie is gone, and the session and
      // CSRF requests racing on this page can each set a new one. A sign-out sent with the
      // other token is refused (NextAuth's own "Are you sure?" page), so try again once the
      // cookie has settled, and always land on our sign-in page.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          const res = await signOut({ redirect: false, callbackUrl: target });
          if (!res?.url?.includes('csrf=true')) break;
        } catch {
          /* network hiccup: try again */
        }
      }
      window.location.replace(target);
    })();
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
