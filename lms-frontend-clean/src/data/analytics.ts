/**
 * Analytics payload types. Every figure on the Analytics pages is computed by
 * the backend (`/analytics/*`), which is the single source of truth for
 * progress, pace and overdue logic (company-specific curricula included), so
 * the charts always agree with the rest of the system. The client only renders.
 */

export interface OrgKpi {
  totalEmployees: number;
  avgProgress: number;
  onPace: number;
  atRisk: number;
  completedAll: number;
  overdueSections: number;
  /** Invited or deactivated employees: in the headcount, but not in on pace / at risk / completed. */
  notActive?: number;
}

export interface CourseCompletionRow {
  slug: string; title: string; shortLabel: string; avg: number;
  /** Active employees the series has opened for; 0 = nobody can start it yet (older servers leave it out). */
  open?: number;
}

/** Whether anyone can work on the series yet. A series nobody has open is never "behind" (H2). */
export function isSeriesOpen(row: Pick<CourseCompletionRow, 'open'> | undefined): boolean {
  return row?.open === undefined || row.open > 0;
}

/** The open series with the lowest average completion under {@code threshold}%, for HR's "needs attention". */
export function weakestOpenSeries<T extends CourseCompletionRow>(rows: readonly T[], threshold = 50): T | null {
  const open = rows.filter(isSeriesOpen).sort((a, b) => a.avg - b.avg);
  return open.length > 0 && open[0].avg < threshold ? open[0] : null;
}
export interface FunnelRow { slug: string; title: string; shortLabel: string; completed: number; inProgress: number; notStarted: number; }
export interface StatusSlice { key: 'on-pace' | 'at-risk' | 'completed-all'; name: string; value: number; }
export interface DeptRow { department: string; avg: number; atRisk: number; headcount: number; }
export interface BucketRow { bucket: string; count: number; }
export interface OverdueRow { slug: string; title: string; shortLabel: string; overdue: number; }
export interface VelocityPoint { week: string; lessons: number; }
export interface QuizStatRow { quiz: string; passRate: number; avgAttempts: number; }
export interface AtRiskRow { id: string; name: string; department: string; overdue: number; percent: number; }

/** Everything the Analytics page renders for one company/department scope. */
export interface AnalyticsBundle {
  org: OrgKpi;
  byCourse: CourseCompletionRow[];
  funnel: FunnelRow[];
  status: StatusSlice[];
  byDepartment: DeptRow[];
  distribution: BucketRow[];
  overdue: OverdueRow[];
  velocity: VelocityPoint[];
  quizStats: QuizStatRow[];
  atRisk: AtRiskRow[];
}

/** One lesson across the team (GET /analytics/courses…). */
export interface LessonTeamRow { position: number; title: string; done: number; overdue: number; notReleased: number; total: number }

/** A course's team totals and per-lesson status, everyone measured on their own schedule. */
export interface CourseTeamRow {
  slug: string;
  title: string;
  phase: number;
  enrolled: number;
  completed: number;
  inProgress: number;
  notStarted: number;
  atRisk: number;
  averagePercent: number;
  lessons: LessonTeamRow[];
}

export interface TeamMemberRow { id: string; name: string; department: string; percent: number; pace: string }

/** GET /analytics/courses/{slug}: the course plus the people with least progress first. */
export interface CourseTeamDetail { course: CourseTeamRow; team: TeamMemberRow[]; teamTotal: number }
