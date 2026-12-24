'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';

// The name a detail page gives its own breadcrumb ("Mike Perera" instead of an id).
let current: { path: string; text: string } | null = null;
const listeners = new Set<() => void>();

function set(next: typeof current) {
  current = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The label the page at {@code path} set for itself, if any. */
export function useBreadcrumbLabel(path: string): string | null {
  const label = useSyncExternalStore(subscribe, () => current, () => null);
  return label && label.path === path ? label.text : null;
}

/** The browser tab title for a detail page, in the root layout's "%s | Spaize Trans" form. */
export const tabTitleFor = (text: string) => `${text} | Spaize Trans`;

/**
 * Render on a detail page to name the last breadcrumb, e.g. {@code <BreadcrumbLabel text={employee.fullName} />}.
 * With {@code tabTitle}, the browser tab is named after it too (client pages have no metadata of their own).
 */
export function BreadcrumbLabel({ text, tabTitle = false }: { text: string; tabTitle?: boolean }) {
  const pathname = usePathname();
  useEffect(() => {
    set({ path: pathname, text });
    return () => { if (current?.path === pathname) set(null); };
  }, [pathname, text]);
  useEffect(() => {
    if (!tabTitle) return;
    const previous = document.title;
    document.title = tabTitleFor(text);
    return () => { document.title = previous; };
  }, [tabTitle, text]);
  return null;
}
