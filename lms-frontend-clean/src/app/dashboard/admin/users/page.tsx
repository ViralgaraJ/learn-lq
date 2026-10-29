import type { Metadata } from 'next';
import { UserManagementClient } from '@/components/dashboard/admin/UserManagementClient';

export const metadata: Metadata = { title: 'User Management' };

const FILTERS = { requests: 'REQUESTS', invited: 'PENDING' } as const;

export default async function UserManagementPage(props: { searchParams: Promise<{ filter?: string }> }) {
  const searchParams = await props.searchParams;
  const filter = searchParams.filter as keyof typeof FILTERS | undefined;
  return <UserManagementClient initialFilter={filter && FILTERS[filter]} />;
}
