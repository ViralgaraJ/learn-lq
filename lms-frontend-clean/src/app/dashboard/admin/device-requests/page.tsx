import type { Metadata } from 'next';
import { DeviceRequestsClient } from '@/components/dashboard/admin/DeviceRequestsClient';

export const metadata: Metadata = { title: 'Device Requests' };

export default function DeviceRequestsPage() {
  return <DeviceRequestsClient />;
}
