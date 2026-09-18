import type { Metadata } from 'next';
import { EmployeeNotificationsClient } from '@/components/dashboard/employee/EmployeeNotificationsClient';

export const metadata: Metadata = { title: 'Notifications' };

export default function EmployeeNotificationsPage() {
  return <EmployeeNotificationsClient />;
}
