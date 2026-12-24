import type { Metadata } from 'next';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';

import { PageHeader } from '@/components/ui';
import { AccountSecurityCard } from '@/components/dashboard/employee/AccountSecurityCard';
import { MyDevicesCard } from '@/components/dashboard/shared/DeviceSessions';
import { MyDataCard } from '@/components/dashboard/shared/MyDataCard';
import { ProfilePhotoUploader } from '@/components/dashboard/employee/ProfilePhotoUploader';
import { authOptions } from '@/lib/auth';
import { serverGetOrNull } from '@/lib/server/api';

export const metadata: Metadata = { title: 'My Profile' };

export default async function HRProfilePage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect('/auth/login');

  const me = await serverGetOrNull<{ email: string; pendingEmail: string | null }>('/auth/me');

  return (
    <div className="mx-auto max-w-2xl space-y-5 py-1">
      <PageHeader title="My Profile" subtitle="Update your photo, password and sign-in email, manage your signed-in devices, and download your data." />
      <ProfilePhotoUploader name={session.user.name ?? 'HR'} initialPhotoUrl={session.user.image} />
      <AccountSecurityCard email={me?.email ?? session.user.email ?? ''} pendingEmail={me?.pendingEmail} />
      <MyDevicesCard />
      <MyDataCard role="HR" />
    </div>
  );
}
