'use client';

import { useEffect, useRef, useState } from 'react';

import { cn } from '@/lib/utils';

const SECTIONS = [
  { id: 'course-details', label: 'Details' },
  { id: 'course-videos', label: 'Lessons & videos' },
  { id: 'course-curriculum', label: 'Curriculum by company' },
];

/**
 * In-page section tabs for the (long, multi-concern) course edit page. Highlights
 * whichever section is in view so long forms stay navigable without splitting them
 * into real tabs (which would lose unsaved details on switch). The bar is a plain rule
 * under the page header; once pinned it becomes a full-width band matching the top bar.
 */
export function CourseSectionNav() {
  const [active, setActive] = useState(SECTIONS[0].id);
  const [stuck, setStuck] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);
  // While a click-scroll is animating, don't let the observer flicker the tabs.
  const lockUntil = useRef(0);

  useEffect(() => {
    const els = SECTIONS.map((s) => document.getElementById(s.id)).filter((el): el is HTMLElement => !!el);
    if (els.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (Date.now() < lockUntil.current) return;
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: '-15% 0px -70% 0px', threshold: 0 },
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const observer = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting), { threshold: 0 });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const go = (e: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    e.preventDefault();
    setActive(id);
    lockUntil.current = Date.now() + 800;
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    history.replaceState(null, '', `#${id}`);
  };

  return (
    <>
      <div ref={sentinel} aria-hidden className="h-px" />
      <nav
        aria-label="Series sections"
        className={cn(
          // -top-5 cancels the scroll area's py-5, so the pinned bar sits flush under the top bar.
          'sticky -top-5 z-20 border-b transition-colors duration-200',
          stuck ? 'border-transparent' : 'border-border/70',
        )}
      >
        {/* Pinned: a full-width band that continues the top bar (same tint, blur and
            rule), clipped by the scroll area, instead of a box around the tabs. */}
        <div
          aria-hidden
          className={cn(
            'pointer-events-none absolute inset-y-0 -left-[100vw] -right-[100vw] -z-10 border-b border-border bg-void/75 backdrop-blur-lg transition-opacity duration-200',
            stuck ? 'opacity-100' : 'opacity-0',
          )}
        />
        <ul className="flex gap-7 overflow-x-auto">
          {SECTIONS.map((s) => {
            const on = active === s.id;
            return (
              <li key={s.id} className="shrink-0">
                <a
                  href={`#${s.id}`}
                  onClick={(e) => go(e, s.id)}
                  aria-current={on ? 'true' : undefined}
                  className={cn(
                    'relative block py-3.5 text-[13px] font-bold transition-colors focus-visible:outline-none focus-visible:text-cyan',
                    "after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-full after:transition-colors after:content-['']",
                    on ? 'text-cyan after:bg-cyan' : 'text-text3 after:bg-transparent hover:text-text2',
                  )}
                >
                  {s.label}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
