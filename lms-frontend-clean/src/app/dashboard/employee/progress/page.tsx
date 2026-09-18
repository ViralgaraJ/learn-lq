import type { Metadata } from 'next';

import { EmployeeProgressClient } from '@/components/dashboard/employee/EmployeeProgressClient';

export const metadata: Metadata = { title: 'My Progress' };

export default function EmployeeProgressPage() {
  return <EmployeeProgressClient />;
}
