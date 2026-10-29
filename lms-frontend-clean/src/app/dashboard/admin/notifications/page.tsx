import type { Metadata } from 'next';

import { AdminNotificationsClient } from '@/components/dashboard/admin/AdminNotificationsClient';
import type { Broadcast, DeadlineAlert } from '@/data/notifications';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Notifications' };
export const dynamic = 'force-dynamic';

interface CompanyLite { id: string; name: string; active: boolean }

export default async function AdminNotificationsPage() {
  const [broadcasts, alerts, companies] = await Promise.all([
    // Every announcement with its reach and seen count, withdrawn ones too.
    serverGet<Broadcast[]>('/notifications/broadcasts/sent'),
    serverGet<DeadlineAlert[]>('/notifications/alerts'),
    serverGet<CompanyLite[]>('/companies'),
  ]);
  return <AdminNotificationsClient broadcasts={broadcasts} alerts={alerts} companies={companies} />;
}
