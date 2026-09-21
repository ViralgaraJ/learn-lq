import type { Metadata } from 'next';

import { CoursesClient } from '@/components/dashboard/admin/CoursesClient';
import type { CourseAdminRow } from '@/lib/services/courses';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Courses' };
export const dynamic = 'force-dynamic';

export default async function AdminCoursesPage() {
  const courses = await serverGet<CourseAdminRow[]>('/courses/admin/overview');
  return <CoursesClient courses={courses} />;
}
