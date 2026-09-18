import type { Metadata } from 'next';

import { PresenterFormClient } from '@/components/dashboard/admin/PresenterFormClient';

export const metadata: Metadata = { title: 'New Presenter' };

export default function AdminNewPresenterPage() {
  return <PresenterFormClient mode="create" />;
}
