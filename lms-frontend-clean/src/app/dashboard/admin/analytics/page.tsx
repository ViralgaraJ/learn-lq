import type { Metadata } from 'next';

import { AnalyticsClient } from '@/components/dashboard/hr/analytics/AnalyticsClient';
import type { EmployeeRecord } from '@/data/employees';
import { fetchAnalyticsBundle, type CompanyRow } from '@/lib/services/analytics';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Analytics' };
export const dynamic = 'force-dynamic';

export default async function AdminAnalyticsPage() {
  // Platform-wide analytics computed by the backend (all companies); the client
  // can narrow to one company/department. Admin has no per-employee route, so
  // at-risk rows render without drill-down links (no employeeBasePath).
  const [initial, roster, companyRows] = await Promise.all([
    fetchAnalyticsBundle(serverGet),
    serverGet<EmployeeRecord[]>('/employees'),
    serverGet<CompanyRow[]>('/analytics/by-company'),
  ]);

  return (
    <AnalyticsClient
      initial={initial}
      roster={roster}
      companyRows={companyRows}
      showCompanyFilter
      courseBasePath="/dashboard/admin/courses"
    />
  );
}
