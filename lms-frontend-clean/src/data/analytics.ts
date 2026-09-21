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
}

export interface CourseCompletionRow { slug: string; title: string; shortLabel: string; avg: number; }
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
