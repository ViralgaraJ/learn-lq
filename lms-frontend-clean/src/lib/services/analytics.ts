import type { AnalyticsBundle } from '@/data/analytics';
import { http } from './http';

export interface AnalyticsScope {
  /** Admin-only: narrow to one company. HR/employees are scoped by their token. */
  companyId?: string;
  department?: string;
  /** Velocity window in weeks (default 8). */
  weeks?: number;
}

/** Admin benchmarking row (GET /analytics/by-company). */
export interface CompanyRow {
  id: string;
  name: string;
  active: boolean;
  employees: number;
  avgProgress: number;
  onPace: number;
  atRisk: number;
  completedAll: number;
  overdueSections: number;
}

function query(scope: AnalyticsScope = {}, extra: Record<string, string | number> = {}): string {
  const p = new URLSearchParams();
  if (scope.companyId) p.set('companyId', scope.companyId);
  if (scope.department) p.set('department', scope.department);
  for (const [k, v] of Object.entries(extra)) p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}

/** Backend paths for each part of the bundle, for one scope. Shared by server + client fetchers. */
export function analyticsPaths(scope?: AnalyticsScope): Record<keyof AnalyticsBundle, string> {
  return {
    org: `/analytics/org${query(scope)}`,
    byCourse: `/analytics/by-course${query(scope)}`,
    funnel: `/analytics/funnel${query(scope)}`,
    status: `/analytics/status${query(scope)}`,
    byDepartment: `/analytics/by-department${query(scope)}`,
    distribution: `/analytics/distribution${query(scope)}`,
    overdue: `/analytics/overdue${query(scope)}`,
    velocity: `/analytics/velocity${query(scope, { weeks: scope?.weeks ?? 8 })}`,
    quizStats: `/analytics/quiz-stats${query(scope)}`,
    atRisk: `/analytics/at-risk${query(scope, { limit: 10 })}`,
  };
}

/** Fetch every analytics panel for a scope in parallel, using the given GET function. */
export async function fetchAnalyticsBundle(
  get: <T>(path: string) => Promise<T>,
  scope?: AnalyticsScope,
): Promise<AnalyticsBundle> {
  const p = analyticsPaths(scope);
  const [org, byCourse, funnel, status, byDepartment, distribution, overdue, velocity, quizStats, atRisk] =
    await Promise.all([
      get<AnalyticsBundle['org']>(p.org),
      get<AnalyticsBundle['byCourse']>(p.byCourse),
      get<AnalyticsBundle['funnel']>(p.funnel),
      get<AnalyticsBundle['status']>(p.status),
      get<AnalyticsBundle['byDepartment']>(p.byDepartment),
      get<AnalyticsBundle['distribution']>(p.distribution),
      get<AnalyticsBundle['overdue']>(p.overdue),
      get<AnalyticsBundle['velocity']>(p.velocity),
      get<AnalyticsBundle['quizStats']>(p.quizStats),
      get<AnalyticsBundle['atRisk']>(p.atRisk),
    ]);
  return { org, byCourse, funnel, status, byDepartment, distribution, overdue, velocity, quizStats, atRisk };
}

/**
 * Backend-computed analytics. Company (admin only) + department scope; HR is
 * always scoped to their own company by the token.
 */
export const analyticsApi = {
  bundle: (scope?: AnalyticsScope) => fetchAnalyticsBundle(http, scope),
};
