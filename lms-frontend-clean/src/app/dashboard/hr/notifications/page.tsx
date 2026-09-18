import type { Metadata } from 'next';

import { HRNotificationsClient } from '@/components/dashboard/hr/HRNotificationsClient';

export const metadata: Metadata = { title: 'Notifications' };

export default function HRNotificationsPage() {
  return <HRNotificationsClient />;
}
