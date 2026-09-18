import type { Metadata } from 'next';

import { CourseFormClient } from '@/components/dashboard/admin/CourseFormClient';

export const metadata: Metadata = { title: 'New Course' };

export default function AdminNewCoursePage() {
  return <CourseFormClient mode="create" />;
}
