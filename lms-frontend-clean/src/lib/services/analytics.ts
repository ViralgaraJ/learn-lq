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

/**
 * Every analytics panel for a scope in one request, using the given GET function. The
 * backend calculates everyone's progress once for all panels, which matters for large companies.
 */
export async function fetchAnalyticsBundle(
  get: <T>(path: string) => Promise<T>,
  scope?: AnalyticsScope,
): Promise<AnalyticsBundle> {
  return get<AnalyticsBundle>(`/analytics/bundle${query(scope, { weeks: scope?.weeks ?? 8, atRiskLimit: 10 })}`);
}

/**
 * Backend-computed analytics. Company (admin only) + department scope; HR is
 * always scoped to their own company by the token.
 */
export const analyticsApi = {
  bundle: (scope?: AnalyticsScope) => fetchAnalyticsBundle(http, scope),
};
