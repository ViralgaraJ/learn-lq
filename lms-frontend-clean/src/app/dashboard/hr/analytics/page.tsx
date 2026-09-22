import type { Metadata } from 'next';

import { AnalyticsClient } from '@/components/dashboard/hr/analytics/AnalyticsClient';
import type { EmployeeRecord } from '@/data/employees';
import { fetchAnalyticsBundle } from '@/lib/services/analytics';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Analytics' };

export default async function HRAnalyticsPage() {
  // Every figure is computed by the backend, scoped to the HR user's company by
  // their token. The roster is only used to populate the department filter.
  const [initial, roster] = await Promise.all([
    fetchAnalyticsBundle(serverGet),
    serverGet<EmployeeRecord[]>('/employees'),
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
