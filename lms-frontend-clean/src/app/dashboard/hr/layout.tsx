import type { ReactNode } from 'react';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';

import { authOptions } from '@/lib/auth';

export default async function HRLayout({ children }: { children: ReactNode }) {
  const session = await getServerSession(authOptions);

  if (!session) redirect('/auth/login');
  if (session.user.role !== 'HR') {
    if (session.user.role === 'ADMIN') redirect('/dashboard/admin');
    else redirect('/dashboard/employee');
  }

  return <>{children}</>;
}
