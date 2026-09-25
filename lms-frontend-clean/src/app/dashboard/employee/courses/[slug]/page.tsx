import type { Metadata } from 'next';
import { getServerSession } from 'next-auth';
import { notFound, redirect } from 'next/navigation';

import { authOptions } from '@/lib/auth';
import { CoursePage } from '@/components/dashboard/employee/CoursePage';
import type { Course } from '@/data/courses';
import { serverGetOrNull } from '@/lib/server/api';
import { BreadcrumbLabel } from '@/components/layout/BreadcrumbLabel';

interface PageProps {
  params: { slug: string };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const course = await serverGetOrNull<Course>(`/courses/${params.slug}`);
  return { title: course ? course.title : 'Course' };
}

export default async function CourseRoute({ params }: PageProps) {
  const session = await getServerSession(authOptions);
  if (!session) redirect('/auth/login');

  const course = await serverGetOrNull<Course>(`/courses/${params.slug}`);
  if (!course) notFound();

  // Per-employee drip start (HR override) is fetched client-side in CoursePage
  // via scheduleApi; it falls back to the course's default schedule.
  return (
    <>
      <BreadcrumbLabel text={course.title} />
      <CoursePage course={course} />
    </>
  );
}
