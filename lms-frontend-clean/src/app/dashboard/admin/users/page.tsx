import type { Metadata } from 'next';
import { UserManagementClient } from '@/components/dashboard/admin/UserManagementClient';

export const metadata: Metadata = { title: 'User Management' };

const FILTERS = { requests: 'REQUESTS', invited: 'PENDING' } as const;

export default function UserManagementPage({ searchParams }: { searchParams: { filter?: string } }) {
  const filter = searchParams.filter as keyof typeof FILTERS | undefined;
  return <UserManagementClient initialFilter={filter && FILTERS[filter]} />;
}
