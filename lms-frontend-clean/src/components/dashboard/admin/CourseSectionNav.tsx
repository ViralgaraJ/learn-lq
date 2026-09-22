'use client';

import { useEffect, useState } from 'react';

import { cn } from '@/lib/utils';

const SECTIONS = [
  { id: 'course-details', label: 'Details' },
  { id: 'course-videos', label: 'Lessons & videos' },
  { id: 'course-curriculum', label: 'Curriculum by company' },
];

/**
 * In-page jump nav for the (long, multi-concern) course edit page. Highlights
 * whichever section is currently in view so long forms stay navigable without
 * splitting them into tabs (which would lose unsaved details on switch).
 */
export function CourseSectionNav() {
  const [active, setActive] = useState(SECTIONS[0].id);

  useEffect(() => {
    const els = SECTIONS.map((s) => document.getElementById(s.id)).filter((el): el is HTMLElement => !!el);
    if (els.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: '-10% 0px -75% 0px', threshold: 0 },
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (
    <nav
      aria-label="Jump to section"
      className="sticky top-0 z-10 -mx-4 mb-2 flex gap-1.5 overflow-x-auto border-b border-border bg-void/85 px-4 py-2.5 backdrop-blur-lg sm:-mx-6 sm:px-6"
    >
      {SECTIONS.map((s) => (
        <a
          key={s.id}
          href={`#${s.id}`}
          className={cn(
            'shrink-0 rounded-full border px-3.5 py-1.5 text-[12.5px] font-bold transition-colors',
            active === s.id ? 'border-border2 bg-cyan-dim text-cyan' : 'border-border text-text3 hover:border-border2 hover:text-text2',
          )}
        >
          {s.label}
        </a>
      ))}
    </nav>
  );
}
