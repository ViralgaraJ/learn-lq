import type { Metadata } from 'next';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';

import { PageHeader } from '@/components/ui';
import { ProfilePhotoUploader } from '@/components/dashboard/employee/ProfilePhotoUploader';
import { authOptions } from '@/lib/auth';

export const metadata: Metadata = { title: 'My Profile' };

export default async function HRProfilePage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect('/auth/login');

  return (
    <div className="mx-auto max-w-2xl space-y-5 py-1">
      <PageHeader title="My Profile" subtitle="Update the photo that appears on your account." />
      <ProfilePhotoUploader name={session.user.name ?? 'HR'} initialPhotoUrl={session.user.image} />
    </div>
  );
}
