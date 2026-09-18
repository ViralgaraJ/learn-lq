import { redirect } from 'next/navigation';

import { getDefaultCourse, type Course } from '@/data/courses';
import { serverGet } from '@/lib/server/api';

export default async function CoursesIndexPage() {
  const courses = await serverGet<Course[]>('/courses');
  redirect(`/dashboard/employee/courses/${getDefaultCourse(new Date(), courses).slug}`);
}
