'use client';

import { useEffect, useState } from 'react';

/** Below Tailwind's `sm`: charts switch to their phone layout. */
const QUERY = '(max-width: 639px)';

/**
 * True on phone-width screens. Starts false (the server renders the desktop charts) and
 * follows the screen as it is resized or rotated.
 */
export function useCompactCharts(): boolean {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(QUERY);
    const update = () => setCompact(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return compact;
}
