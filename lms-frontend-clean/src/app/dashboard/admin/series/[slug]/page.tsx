import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { CourseCurriculumClient } from '@/components/dashboard/admin/CourseCurriculumClient';
import { CourseFormClient } from '@/components/dashboard/admin/CourseFormClient';
import { CourseVideosClient } from '@/components/dashboard/admin/CourseVideosClient';
import type { Course } from '@/data/courses';
import { serverGetOrNull } from '@/lib/server/api';
import { BreadcrumbLabel } from '@/components/layout/BreadcrumbLabel';

interface PageProps {
  params: { slug: string };
  searchParams?: { created?: string };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const course = await serverGetOrNull<Course>(`/courses/${params.slug}`);
  return { title: course ? `Edit · ${course.title}` : 'Edit series' };
}

export default async function AdminEditCoursePage({ params, searchParams }: PageProps) {
  const course = await serverGetOrNull<Course>(`/courses/${params.slug}`);
  if (!course) notFound();
  return (
    <>
      <BreadcrumbLabel text={course.title} />
      <CourseFormClient mode="edit" initial={course} created={searchParams?.created === '1'}>
        <CourseVideosClient
          courseSlug={course.slug}
          sections={course.sections.map((s) => ({ id: s.id, title: s.title }))}
        />
        <CourseCurriculumClient courseSlug={course.slug} />
      </CourseFormClient>
    </>
  );
}
