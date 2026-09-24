'use client';

import { useEffect } from 'react';
import { useSession } from 'next-auth/react';

import { sessionApi } from '@/lib/services';
import { sessionEndedUrl } from '@/lib/deviceSession';

const PING_MS = 60_000;

/**
 * Notices when this device's session has been ended elsewhere (another device
 * took its slot, the user or an admin signed it out) and signs out with the
 * reason, even on a page that is just sitting open. Renders nothing.
 */
export function SessionGuard() {
  const { data: session } = useSession();

  // A refresh already failed because the session was revoked. Other refresh errors
  // (backend briefly unreachable) are left alone: they recover on the next refresh.
  useEffect(() => {
    const error = session?.error;
    if (!error?.startsWith('SessionRevoked:')) return;
    window.location.assign(sessionEndedUrl(error.slice('SessionRevoked:'.length)));
  }, [session?.error]);

  // Idle pages make no requests, so ping while the tab is visible and on focus.
  // A revoked session answers 401 and http() takes it from there.
  useEffect(() => {
    const ping = () => {
      if (document.visibilityState === 'visible') sessionApi.ping().catch(() => {});
    };
    const t = setInterval(ping, PING_MS);
    window.addEventListener('focus', ping);
    return () => {
      clearInterval(t);
      window.removeEventListener('focus', ping);
    };
  }, []);

  return null;
}
