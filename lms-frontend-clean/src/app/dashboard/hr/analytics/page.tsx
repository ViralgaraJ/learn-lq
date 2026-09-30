import type { Metadata } from 'next';

import { AnalyticsClient, type FilterEmployee } from '@/components/dashboard/hr/analytics/AnalyticsClient';
import { fetchAnalyticsBundle } from '@/lib/services/analytics';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Analytics' };

export default async function HRAnalyticsPage() {
  // Every figure is computed by the backend, scoped to the HR user's company by
  // their token. The filter options are the company's departments (not the roster).
  const [initial, roster] = await Promise.all([
    fetchAnalyticsBundle(serverGet),
    serverGet<FilterEmployee[]>('/analytics/filters'),
  ]);

  return (
    <AnalyticsClient
      initial={initial}
      roster={roster}
      employeeBasePath="/dashboard/hr/employees"
      courseBasePath="/dashboard/hr/courses"
    />
  );
}
