import type { Metadata } from 'next';

import { HRActivityClient } from '@/components/dashboard/admin/hr-activity/HRActivityClient';
import { AUDIT_PAGE_SIZE, type AuditPage, type AuditSummary } from '@/lib/services/audit';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'HR Activity' };
export const dynamic = 'force-dynamic';

interface CompanyApiRow { id: string; name: string }

export default async function AdminHRActivityPage() {
  const [summary, firstPage, companies] = await Promise.all([
    serverGet<AuditSummary>('/audit/hr/summary'),
    serverGet<AuditPage>(`/audit/hr?size=${AUDIT_PAGE_SIZE}`),
    serverGet<CompanyApiRow[]>('/companies'),
  ]);
  return (
    <HRActivityClient
      initialSummary={summary}
      initialPage={firstPage}
      companies={companies.map((c) => ({ id: c.id, name: c.name })).sort((a, b) => a.name.localeCompare(b.name))}
    />
  );
}
