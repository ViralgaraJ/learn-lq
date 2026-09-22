import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { CourseCurriculumClient } from '@/components/dashboard/admin/CourseCurriculumClient';
import { CourseFormClient } from '@/components/dashboard/admin/CourseFormClient';
import { CourseSectionNav } from '@/components/dashboard/admin/CourseSectionNav';
import { CourseVideosClient } from '@/components/dashboard/admin/CourseVideosClient';
import type { Course } from '@/data/courses';
import { serverGetOrNull } from '@/lib/server/api';

interface PageProps {
  params: { slug: string };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const course = await serverGetOrNull<Course>(`/courses/${params.slug}`);
  return { title: course ? `Edit · ${course.title}` : 'Edit course' };
}

export default async function AdminEditCoursePage({ params }: PageProps) {
  const course = await serverGetOrNull<Course>(`/courses/${params.slug}`);
  if (!course) notFound();
  return (
    <>
      <CourseSectionNav />
      <CourseFormClient mode="edit" initial={course} />
      <CourseVideosClient
        courseSlug={course.slug}
        sections={course.sections.map((s) => ({ id: s.id, title: s.title }))}
      />
      <CourseCurriculumClient courseSlug={course.slug} />
    </>
  );
}
