import type { Metadata } from 'next';

import { PresentersClient } from '@/components/dashboard/admin/PresentersClient';
import type { Presenter } from '@/data/presenters';
import type { CourseAdminRow } from '@/lib/services/courses';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Presenters' };
export const dynamic = 'force-dynamic';

export default async function AdminPresentersPage() {
  const [presenters, courses] = await Promise.all([
    serverGet<Presenter[]>('/presenters'),
    serverGet<CourseAdminRow[]>('/courses/admin/overview'),
  ]);
  return <PresentersClient presenters={presenters} courses={courses} />;
}
