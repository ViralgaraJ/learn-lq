import type { Metadata } from 'next';

import { AdminNotificationsClient } from '@/components/dashboard/admin/AdminNotificationsClient';
import type { Broadcast, DeadlineAlert } from '@/data/notifications';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Notifications' };
export const dynamic = 'force-dynamic';

interface CompanyLite { id: string; name: string; active: boolean }

export default async function AdminNotificationsPage() {
  const [broadcasts, alerts, companies] = await Promise.all([
    serverGet<Broadcast[]>('/notifications/broadcasts'),
    serverGet<DeadlineAlert[]>('/notifications/alerts'),
    serverGet<CompanyLite[]>('/companies'),
  ]);
  return <AdminNotificationsClient broadcasts={broadcasts} alerts={alerts} companies={companies} />;
}
