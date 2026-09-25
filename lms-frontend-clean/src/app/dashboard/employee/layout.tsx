import type { ReactNode } from 'react';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';

import { authOptions } from '@/lib/auth';

/** Only employees may open these pages; everyone else goes to their own dashboard. */
export default async function EmployeeLayout({ children }: { children: ReactNode }) {
  const session = await getServerSession(authOptions);

  if (!session) redirect('/auth/login');
  if (session.user.role !== 'EMPLOYEE') {
    if (session.user.role === 'ADMIN') redirect('/dashboard/admin');
    else redirect('/dashboard/hr');
  }

  return <>{children}</>;
}
