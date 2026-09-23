import type { Metadata } from 'next';

import { EmployeeCoursesClient } from '@/components/dashboard/employee/EmployeeCoursesClient';
import type { Course } from '@/data/courses';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'My Courses' };

export default async function EmployeeCoursesPage() {
  const courses = await serverGet<Course[]>('/courses');
  return <EmployeeCoursesClient courses={courses} />;
}
