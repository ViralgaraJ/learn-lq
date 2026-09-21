import type { Metadata } from 'next';

import { QuizzesClient } from '@/components/dashboard/admin/QuizzesClient';
import type { Course } from '@/data/courses';
import type { QuizAdminRow } from '@/lib/services/quizzes';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Quizzes' };
export const dynamic = 'force-dynamic';

export default async function AdminQuizzesPage() {
  const [quizzes, courses] = await Promise.all([
    serverGet<QuizAdminRow[]>('/quizzes/admin/overview'),
    serverGet<Course[]>('/courses'),
  ]);
  // Lessons that have no quiz yet, for the "coverage" KPI and the Add-quiz hint.
  const withQuiz = new Set(quizzes.map((q) => `${q.courseSlug}#${q.sectionId}`));
  const lessons = courses.flatMap((c) => c.sections.map((s) => ({ course: c.slug, id: s.id })));
  const uncovered = lessons.filter((l) => !withQuiz.has(`${l.course}#${l.id}`)).length;
  return <QuizzesClient quizzes={quizzes} totalLessons={lessons.length} uncovered={uncovered} />;
}
