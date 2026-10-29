import type { Metadata } from 'next';

import { HREmployeesClient } from '@/components/dashboard/hr/HREmployeesClient';

export const metadata: Metadata = { title: 'Employees' };

export default async function HREmployeesPage(props: { searchParams: Promise<{ filter?: string; action?: string }> }) {
  const searchParams = await props.searchParams;
  return (
    <HREmployeesClient
      initialTab={searchParams.filter === 'requests' ? 'REQUESTS' : undefined}
      openAdd={searchParams.action === 'add'}
    />
  );
}
