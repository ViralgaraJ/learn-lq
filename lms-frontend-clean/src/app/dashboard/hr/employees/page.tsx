import type { Metadata } from 'next';

import { HREmployeesClient } from '@/components/dashboard/hr/HREmployeesClient';

export const metadata: Metadata = { title: 'Employees' };

export default function HREmployeesPage({ searchParams }: { searchParams: { filter?: string; action?: string } }) {
  return (
    <HREmployeesClient
      initialTab={searchParams.filter === 'requests' ? 'REQUESTS' : undefined}
      openAdd={searchParams.action === 'add'}
    />
  );
}
