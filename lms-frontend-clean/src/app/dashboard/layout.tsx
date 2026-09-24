import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';

import { authOptions } from '@/lib/auth';
import { AppShell } from '@/components/layout/AppShell';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);
  if (!session) redirect('/auth/login');

  const role = session.user.role ?? 'EMPLOYEE';

  return (
    <AppShell role={role} user={{ name: session.user.name, email: session.user.email, image: session.user.image }}>
      {children}
    </AppShell>
  );
}
