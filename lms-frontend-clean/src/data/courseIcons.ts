import { Award, Banknote, Brain, Cpu, Megaphone, Target, Users2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/**
 * Icon lookup for the course catalog.
 *
 * Lives separately from `courses.ts` so that the course data stays a
 * pure serializable record — React Server Components can pass `Course`
 * values into client components without choking on non-serializable
 * function refs.
 */
export const COURSE_ICONS: Record<string, LucideIcon> = {
  'self-awareness-foundation':    Brain,
  'personal-productivity-habits': Target,
  'communication-interpersonal':  Megaphone,
  'leadership-management':        Users2,
  'career-growth-excellence':     Award,
  'financial-life-future':        Banknote,
  'ai-business-grooming':         Cpu,
};

export function getCourseIcon(slug: string): LucideIcon {
  return COURSE_ICONS[slug] ?? Brain;
}
