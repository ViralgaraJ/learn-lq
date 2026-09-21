import type { Metadata } from 'next';

import { AccessRequestsClient } from '@/components/dashboard/shared/AccessRequestsClient';
import type { AccessRequest } from '@/lib/services/accessRequests';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Access Requests' };
export const dynamic = 'force-dynamic';

export default async function HRAccessRequestsPage() {
  const initial = await serverGet<AccessRequest[]>('/access-requests');
  return <AccessRequestsClient initial={initial} />;
}
