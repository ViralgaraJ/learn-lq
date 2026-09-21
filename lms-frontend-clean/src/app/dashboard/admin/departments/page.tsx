import type { Metadata } from 'next';

import {
  DepartmentsClient,
  type CompanyOption,
  type DeptStats,
  type PersonRow,
} from '@/components/dashboard/admin/DepartmentsClient';
import type { DeptRow } from '@/data/analytics';
import type { DepartmentDetail } from '@/lib/services/departments';
import { serverGet, serverGetOrNull } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Departments' };
export const dynamic = 'force-dynamic';

interface CompanyApiRow { id: string; name: string; active: boolean }

export default async function AdminDepartmentsPage() {
  const [departments, users, companies] = await Promise.all([
    serverGet<DepartmentDetail[]>('/departments/details'),
    serverGet<PersonRow[]>('/users'),
    serverGet<CompanyApiRow[]>('/companies'),
  ]);

  // Progress / at-risk per department come from the same backend analytics as
  // the Analytics page (per company, matched by department name).
  const withDepartments = Array.from(new Set(departments.map((d) => d.companyId)));
  const stats: Record<string, DeptStats> = {};
  await Promise.all(withDepartments.map(async (companyId) => {
    const rows = await serverGetOrNull<DeptRow[]>(`/analytics/by-department?companyId=${companyId}`);
    (rows ?? []).forEach((r) => {
      stats[`${companyId}::${r.department}`] = { avg: r.avg, atRisk: r.atRisk };
    });
  }));

  const options: CompanyOption[] = companies.filter((c) => c.active).map((c) => ({ id: c.id, name: c.name }));
  return <DepartmentsClient departments={departments} people={users} companies={options} stats={stats} />;
}
