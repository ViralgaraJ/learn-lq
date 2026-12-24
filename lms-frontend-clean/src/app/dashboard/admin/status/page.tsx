import type { Metadata } from 'next';

import { AdminStatusClient } from '@/components/dashboard/admin/AdminStatusClient';

export const metadata: Metadata = { title: 'Status page' };

export default function AdminStatusPage() {
  return <AdminStatusClient />;
}
