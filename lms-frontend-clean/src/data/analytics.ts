/**
 * HR analytics aggregations — pure, serializable derivations of the existing
 * employee/course rollups. Real charts (1–6) take `EmployeeSummary[]` so the
 * client can recompute them for a department filter. Charts 7–8 are clearly
 * SIMULATED (deterministic, no Math.random → no hydration mismatch) until the
 * Spring Boot backend serves real time-series + quiz aggregates.
 */
import { COURSES } from './courses';
import { SEED_QUIZZES } from './quizzes';
import type { EmployeeSummary } from './employees';

export interface CourseMeta {
  slug: string;
  title: string;
  /** Short axis label, e.g. "P1". */
  short: string;
}

export const COURSE_META: CourseMeta[] = COURSES.map((c) => ({
  slug: c.slug,
  title: c.title,
  short: `P${c.phase}`,
}));

function avg(nums: number[]): number {
  return nums.length === 0 ? 0 : Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
}

// 1 — Avg completion by course
export interface CourseCompletionRow { short: string; title: string; avg: number; }
export function courseCompletion(rows: EmployeeSummary[]): CourseCompletionRow[] {
  return COURSE_META.map((m) => ({
    short: m.short,
    title: m.title,
    avg: avg(rows.map((s) => s.perCourse.find((c) => c.courseSlug === m.slug)?.percent ?? 0)),
  }));
}

// 2 — Enrollment funnel by course (completed / in-progress / not-started)
export interface FunnelRow { short: string; title: string; completed: number; inProgress: number; notStarted: number; }
export function enrollmentFunnel(rows: EmployeeSummary[]): FunnelRow[] {
  return COURSE_META.map((m) => {
    let completed = 0, inProgress = 0, notStarted = 0;
    for (const s of rows) {
      const slot = s.perCourse.find((c) => c.courseSlug === m.slug);
      if (!slot) continue;
      if (slot.pace === 'complete') completed++;
      else if (slot.pace === 'not-started' || slot.pace === 'locked') notStarted++;
      else inProgress++;
    }
    return { short: m.short, title: m.title, completed, inProgress, notStarted };
  });
}

// 3 — Org status split
export interface StatusSlice { name: string; key: 'on-pace' | 'at-risk' | 'completed-all'; value: number; }
export function statusSplit(rows: EmployeeSummary[]): StatusSlice[] {
  // NOTE: single pass with one reference to `rows`. Do not reintroduce a nested
  // helper that reads `rows` multiple times — SWC's production minifier inlines
  // it incorrectly (leaves a dangling param reference → runtime ReferenceError).
  let onPace = 0;
  let atRisk = 0;
  let completedAll = 0;
  for (const s of rows) {
    if (s.status === 'on-pace') onPace += 1;
    else if (s.status === 'at-risk') atRisk += 1;
    else if (s.status === 'completed-all') completedAll += 1;
  }
  return [
    { name: 'On pace', key: 'on-pace', value: onPace },
    { name: 'At risk', key: 'at-risk', value: atRisk },
    { name: 'Completed all', key: 'completed-all', value: completedAll },
  ];
}

// 4 — Department performance
export interface DeptRow { department: string; avg: number; atRisk: number; headcount: number; }
export function departmentPerformance(rows: EmployeeSummary[]): DeptRow[] {
  const byDept = new Map<string, EmployeeSummary[]>();
  for (const s of rows) {
    const d = s.employee.department;
    byDept.set(d, [...(byDept.get(d) ?? []), s]);
  }
  return Array.from(byDept.entries())
    .map(([department, list]) => ({
      department,
      avg: avg(list.map((s) => s.overallPercent)),
      atRisk: list.filter((s) => s.status === 'at-risk').length,
      headcount: list.length,
    }))
    .sort((a, b) => b.avg - a.avg);
}

// 5 — Progress distribution (buckets of overall %)
export interface BucketRow { bucket: string; count: number; }
export function progressBuckets(rows: EmployeeSummary[]): BucketRow[] {
  const edges = [0, 20, 40, 60, 80, 100];
  const labels = ['0–20', '21–40', '41–60', '61–80', '81–100'];
  const counts = new Array(labels.length).fill(0);
  for (const s of rows) {
    const p = s.overallPercent;
    let idx = edges.findIndex((e, i) => i > 0 && p <= e) - 1;
    if (p === 0) idx = 0;
    if (idx < 0) idx = labels.length - 1;
    counts[Math.min(idx, labels.length - 1)]++;
  }
  return labels.map((bucket, i) => ({ bucket, count: counts[i] }));
}

// 6 — Overdue sections by course
export interface OverdueRow { short: string; title: string; overdue: number; }
export function overdueByCourse(rows: EmployeeSummary[]): OverdueRow[] {
  return COURSE_META.map((m) => ({
    short: m.short,
    title: m.title,
    overdue: rows.reduce((sum, s) => sum + (s.perCourse.find((c) => c.courseSlug === m.slug)?.overdueCount ?? 0), 0),
  }));
}

// Top at-risk employees (actionable table)
export interface AtRiskRow { id: string; name: string; department: string; overdue: number; percent: number; }
export function topAtRisk(rows: EmployeeSummary[], n = 6): AtRiskRow[] {
  return rows
    .filter((s) => s.status === 'at-risk')
    .sort((a, b) => b.totalOverdue - a.totalOverdue)
    .slice(0, n)
    .map((s) => ({ id: s.employee.id, name: s.employee.fullName, department: s.employee.department, overdue: s.totalOverdue, percent: s.overallPercent }));
}

// ─── Simulated (deterministic) — replaced by backend later ─────────────────────

// 7 — Completion velocity, last 8 weeks (lessons completed per week)
export interface VelocityPoint { week: string; lessons: number; }
export function simulateVelocity(now: Date = new Date()): VelocityPoint[] {
  const pattern = [9, 14, 11, 18, 22, 17, 25, 21]; // deterministic shape
  const out: VelocityPoint[] = [];
  for (let i = 7; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 7 * 86_400_000);
    out.push({
      week: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      lessons: pattern[7 - i],
    });
  }
  return out;
}

// 8 — Quiz pass rates (per quiz)
export interface QuizStatRow { quiz: string; passRate: number; avgAttempts: number; }
export function simulateQuizStats(): QuizStatRow[] {
  // Deterministic demo figures keyed off the seed quizzes.
  const figures = [
    { passRate: 82, avgAttempts: 1.3 },
    { passRate: 68, avgAttempts: 1.8 },
    { passRate: 91, avgAttempts: 1.1 },
    { passRate: 74, avgAttempts: 1.6 },
  ];
  return SEED_QUIZZES.map((q, i) => ({
    quiz: q.title,
    passRate: figures[i % figures.length].passRate,
    avgAttempts: figures[i % figures.length].avgAttempts,
  }));
}
