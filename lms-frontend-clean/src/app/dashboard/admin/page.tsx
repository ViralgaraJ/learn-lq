import type { Metadata } from 'next';

import {
  AdminOverviewClient,
  type CompanyRow,
  type CourseRow,
  type UserRow,
} from '@/components/dashboard/admin/AdminOverviewClient';
import type { OrgKpi } from '@/data/analytics';
import { serverGet, serverGetOrNull } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Admin Dashboard' };
export const dynamic = 'force-dynamic';

interface CompanyApiRow { id: string; name: string; domain?: string | null; logoUrl?: string | null; active: boolean; createdAt: string }

export default async function AdminDashboardPage() {
  const [org, companies, users, courses, presenters, quizzes] = await Promise.all([
    serverGet<OrgKpi>('/analytics/org'),
    serverGet<CompanyApiRow[]>('/companies'),
    serverGet<UserRow[]>('/users'),
    serverGet<CourseRow[]>('/courses'),
    serverGetOrNull<unknown[]>('/presenters'),
    serverGetOrNull<unknown[]>('/quizzes'),
  ]);

  // Per-company headline numbers from the same backend analytics the Analytics
  // page uses, so they always agree. (Charts live on the Analytics page.)
  const companyRows: CompanyRow[] = await Promise.all(
    companies.map(async (c) => {
      const org = await serverGetOrNull<OrgKpi>(`/analytics/org?companyId=${c.id}`);
      return {
        id: c.id,
        name: c.name,
        logoUrl: c.logoUrl ?? null,
        domain: c.domain ?? null,
        active: c.active,
        createdAt: c.createdAt,
        employees: org?.totalEmployees ?? 0,
        avgProgress: org?.avgProgress ?? 0,
        atRisk: org?.atRisk ?? 0,
        overdueSections: org?.overdueSections ?? 0,
        completedAll: org?.completedAll ?? 0,
      };
    }),
  );

  return (
    <AdminOverviewClient
      org={org}
      companies={companyRows}
      users={users}
      courses={courses}
      presenterCount={presenters?.length ?? 0}
      quizCount={quizzes?.length ?? 0}
    />
  );
}
