import type { Metadata } from 'next';

import { AnalyticsClient, type FilterEmployee } from '@/components/dashboard/hr/analytics/AnalyticsClient';
import { fetchAnalyticsBundle } from '@/lib/services/analytics';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Analytics' };

export default async function HRAnalyticsPage(props: { searchParams: Promise<{ department?: string; focus?: string }> }) {
  const searchParams = await props.searchParams;
  // Every figure is computed by the backend, scoped to the HR user's company by
  // their token. The filter options are the company's departments (not the roster).
  // ?department= opens on that team (a dashboard link); unknown names fall back to everyone.
  const roster = await serverGet<FilterEmployee[]>('/analytics/filters');
  const department = roster.some((e) => e.department === searchParams.department) ? searchParams.department : undefined;
  const initial = await fetchAnalyticsBundle(serverGet, { department });

  return (
    <AnalyticsClient
      initial={initial}
      roster={roster}
      initialDepartment={department}
      focus={searchParams.focus === 'at-risk' ? 'at-risk' : undefined}
      employeeBasePath="/dashboard/hr/employees"
      courseBasePath="/dashboard/hr/series"
    />
  );
}
