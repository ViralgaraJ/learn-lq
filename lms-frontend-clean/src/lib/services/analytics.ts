import type { QuizStatRow, VelocityPoint } from '@/data/analytics';
import { http } from './http';

export interface AnalyticsScope {
  /** Admin-only: narrow to one company. HR/employees are scoped by their token. */
  companyId?: string;
  department?: string;
}

function query(scope: AnalyticsScope = {}, extra: Record<string, string | number> = {}): string {
  const p = new URLSearchParams();
  if (scope.companyId) p.set('companyId', scope.companyId);
  if (scope.department) p.set('department', scope.department);
  for (const [k, v] of Object.entries(extra)) p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}

/**
 * Backend-computed analytics that can't be derived from the employee roster on
 * the client (they need per-completion timestamps / per-attempt data): weekly
 * completion velocity and per-quiz pass rates. Both accept the same company +
 * department scope as the rest of the dashboard.
 */
export const analyticsApi = {
  velocity: (scope?: AnalyticsScope, weeks = 8) =>
    http<VelocityPoint[]>(`/analytics/velocity${query(scope, { weeks })}`),
  quizStats: (scope?: AnalyticsScope) =>
    http<QuizStatRow[]>(`/analytics/quiz-stats${query(scope)}`),
};
