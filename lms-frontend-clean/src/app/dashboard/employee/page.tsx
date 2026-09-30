import { redirect } from 'next/navigation';

import { getDefaultCourse, type Course } from '@/data/courses';
import { serverGet } from '@/lib/server/api';

export default async function EmployeeRootPage() {
  const courses = await serverGet<Course[]>('/courses');
  const course = getDefaultCourse(new Date(), courses);
  // No course assigned yet: My Courses explains that instead of a broken course page.
  redirect(course ? `/dashboard/employee/courses/${course.slug}` : '/dashboard/employee/courses');
}
