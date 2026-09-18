import type { Metadata } from 'next';

import { HREmployeesClient } from '@/components/dashboard/hr/HREmployeesClient';

export const metadata: Metadata = { title: 'Employees' };

export default function HREmployeesPage() {
  return <HREmployeesClient />;
}
