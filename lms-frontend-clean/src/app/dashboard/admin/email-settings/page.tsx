import type { Metadata } from 'next';

import { EmailSettingsClient } from '@/components/dashboard/admin/EmailSettingsClient';
import type { EmailLogPage, EmailOverview, EmailSettings } from '@/lib/services/emailSettings';
import { serverGet, serverGetOrNull } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Email Alerts' };
export const dynamic = 'force-dynamic';

interface CompanyRow { id: string; name: string; active: boolean }

export default async function AdminEmailSettingsPage() {
  const companies = (await serverGet<CompanyRow[]>('/companies'))
    .filter((c) => c.active)
    .map((c) => ({ id: c.id, name: c.name }));
  const first = companies[0];
  const [initial, overview, log] = await Promise.all([
    first ? serverGetOrNull<EmailSettings>(`/email-settings?companyId=${first.id}`) : Promise.resolve(null),
    serverGet<EmailOverview>('/email-settings/overview'),
    serverGet<EmailLogPage>('/email-settings/log?page=0&size=15'),
  ]);
  return <EmailSettingsClient companies={companies} initial={initial} overview={overview} initialLog={log} />;
}
