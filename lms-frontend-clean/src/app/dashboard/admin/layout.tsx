import type { ReactNode } from 'react';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';

import { authOptions } from '@/lib/auth';

/** Only admins may open these pages; everyone else goes to their own dashboard. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await getServerSession(authOptions);

  if (!session) redirect('/auth/login');
  if (session.user.role !== 'ADMIN') {
    if (session.user.role === 'HR') redirect('/dashboard/hr');
    else redirect('/dashboard/employee');
  }

  return <>{children}</>;
}
