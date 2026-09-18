import type { Metadata } from 'next';

import { AdminNotificationsClient } from '@/components/dashboard/admin/AdminNotificationsClient';

export const metadata: Metadata = { title: 'Notifications' };

export default function AdminNotificationsPage() {
  return <AdminNotificationsClient />;
}
