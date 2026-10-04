import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';

import { courseStartFor, lessonStates, nextLesson, timedSections } from '@/components/dashboard/employee/lessonFlow';
import { getDefaultCourse, type Course } from '@/data/courses';
import type { CourseUserProgress, EmployeeSchedule, QuizDef } from '@/data/quizzes';
import { authOptions } from '@/lib/auth';
import { serverGet, serverGetOrNull } from '@/lib/server/api';

/**
 * The course with this learner's next lesson: the earliest phase that has a lesson open and
 * not yet done, so signing in (or coming back after closing the browser) continues where
 * they left off. The course page then opens that lesson, and its video resumes where they
 * stopped.
 */
async function continueCourse(userId: string, courses: Course[], now: Date): Promise<Course | undefined> {
  const schedule = await serverGetOrNull<EmployeeSchedule>(`/schedules/${userId}`);
  const ordered = [...courses].sort((a, b) => a.phase - b.phase);
  const states = await Promise.all(ordered.map(async (course) => {
    const [progress, quizzes] = await Promise.all([
      serverGetOrNull<CourseUserProgress>(`/progress/${userId}/${encodeURIComponent(course.slug)}`),
      serverGetOrNull<QuizDef[]>(`/quizzes?courseSlug=${encodeURIComponent(course.slug)}`),
    ]);
    const quizBySection = Object.fromEntries((quizzes ?? []).map((q) => [q.sectionId, q]));
    const timed = timedSections(course, now, courseStartFor(course, schedule?.programStartDate));
    return lessonStates(timed, quizBySection, progress);
  }));
  const i = states.findIndex((lessons) => nextLesson(lessons));
  return i >= 0 ? ordered[i] : undefined;
}

export default async function EmployeeRootPage() {
  const [session, courses] = await Promise.all([getServerSession(authOptions), serverGet<Course[]>('/courses')]);
  const now = new Date();
  const userId = session?.user?.id;
  const course = (userId ? await continueCourse(userId, courses, now) : undefined) ?? getDefaultCourse(now, courses);
  // No course assigned yet: My Courses explains that instead of a broken course page.
  redirect(course ? `/dashboard/employee/courses/${course.slug}` : '/dashboard/employee/courses');
}
