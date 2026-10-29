import type { Metadata } from 'next';

import { AnalyticsClient, type FilterEmployee } from '@/components/dashboard/hr/analytics/AnalyticsClient';
import { fetchAnalyticsBundle, type CompanyRow } from '@/lib/services/analytics';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Analytics' };
export const dynamic = 'force-dynamic';

export default async function AdminAnalyticsPage(props: { searchParams: Promise<{ department?: string; focus?: string }> }) {
  const searchParams = await props.searchParams;
  // Platform-wide analytics computed by the backend (all companies); the client
  // can narrow to one company/department. Admin has no per-employee route, so
  // at-risk rows render without drill-down links (no employeeBasePath).
  // ?department= opens on that team (a dashboard link); unknown names fall back to everyone.
  const roster = await serverGet<FilterEmployee[]>('/analytics/filters');
  const department = roster.some((e) => e.department === searchParams.department) ? searchParams.department : undefined;
  const [initial, companyRows] = await Promise.all([
    fetchAnalyticsBundle(serverGet, { department }),
    serverGet<CompanyRow[]>('/analytics/by-company'),
  ]);

  return (
    <AnalyticsClient
      initial={initial}
      roster={roster}
      initialDepartment={department}
      focus={searchParams.focus === 'at-risk' ? 'at-risk' : undefined}
      companyRows={companyRows}
      showCompanyFilter
      courseBasePath="/dashboard/admin/series"
    />
  );
}
