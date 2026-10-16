import type { Metadata } from 'next';

import { SeatsAdminClient } from '@/components/dashboard/admin/seats/SeatsAdminClient';
import type { SeatOverview } from '@/lib/services/seats';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Employee Seats' };
export const dynamic = 'force-dynamic';

export default async function AdminSeatsPage() {
  return <SeatsAdminClient initial={await serverGet<SeatOverview>('/seats')} />;
}
