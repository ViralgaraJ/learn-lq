import type { Metadata } from 'next';

import {
  CompaniesClient,
  type CompanyRow,
  type PersonRow,
} from '@/components/dashboard/admin/CompaniesClient';
import type { OrgKpi } from '@/data/analytics';
import { serverGet, serverGetOrNull } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Companies' };
export const dynamic = 'force-dynamic';

interface CompanyApiRow {
  id: string;
  name: string;
  domain?: string | null;
  logoUrl?: string | null;
  active: boolean;
  createdAt: string;
}

export default async function CompaniesPage(props: { searchParams: Promise<{ filter?: string }> }) {
  const searchParams = await props.searchParams;
  const [companies, users] = await Promise.all([
    serverGet<CompanyApiRow[]>('/companies'),
    serverGet<PersonRow[]>('/users'),
  ]);

  // Per-company learning numbers come from the same backend analytics as the
  // Analytics page and the HR dashboards, so they always agree.
  const rows: CompanyRow[] = await Promise.all(
    companies.map(async (c) => {
      const mine = users.filter((u) => u.companyId === c.id);
      const org = await serverGetOrNull<OrgKpi>(`/analytics/org?companyId=${c.id}`);
      return {
        id: c.id,
        name: c.name,
        domain: c.domain ?? null,
        logoUrl: c.logoUrl ?? null,
        active: c.active,
        createdAt: c.createdAt,
        users: mine.length,
        hr: mine.filter((u) => u.role === 'HR').length,
        employees: mine.filter((u) => u.role === 'EMPLOYEE').length,
        awaiting: mine.filter((u) => u.awaitingApproval).length,
        avgProgress: org?.avgProgress ?? 0,
        atRisk: org?.atRisk ?? 0,
        overdueSections: org?.overdueSections ?? 0,
      };
    }),
  );

  return (
    <CompaniesClient
      companies={rows}
      people={users}
      initialTab={searchParams.filter === 'inactive' ? 'INACTIVE' : searchParams.filter === 'active' ? 'ACTIVE' : undefined}
    />
  );
}
