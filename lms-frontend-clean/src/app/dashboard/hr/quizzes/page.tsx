'use client';

import { useEffect, useState } from 'react';
import { ClipboardCheck } from 'lucide-react';

import { Badge, Card, PageHeader } from '@/components/ui';
import type { Course } from '@/data/courses';
import type { QuizDef } from '@/data/quizzes';
import { courseApi, quizApi } from '@/lib/services';

export default function HRQuizzesPage() {
  const [quizzes, setQuizzes] = useState<QuizDef[] | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);

  const courseTitle = (slug: string) => courses.find((c) => c.slug === slug)?.title ?? slug;
  const lessonTitle = (slug: string, id: number) =>
    courses.find((c) => c.slug === slug)?.sections.find((s) => s.id === id)?.title ?? `Lesson ${id}`;

  useEffect(() => {
    quizApi.list().then(setQuizzes);
    courseApi.list().then(setCourses);
  }, []);

  return (
    <div className="space-y-6 py-1">
      <PageHeader title="Quizzes" subtitle="View the quizzes attached to each lesson. Quiz authoring is managed by Admin." />

      {quizzes === null ? (
        <Card padding="lg" className="text-center text-sm font-semibold text-text2">Loading…</Card>
      ) : quizzes.length === 0 ? (
        <Card padding="lg" className="flex flex-col items-center gap-3 py-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-cin border border-border2 bg-cyan/10 text-cyan"><ClipboardCheck size={24} /></div>
          <p className="font-display text-lg font-extrabold text-text">No quizzes yet</p>
          <p className="text-[13px] font-medium text-text2">Admin hasn&apos;t published any quizzes.</p>
        </Card>
      ) : (
        <Card padding="none">
          <ul>
            {quizzes.map((q, idx) => (
              <li key={q.id} className={idx < quizzes.length - 1 ? 'border-b border-border' : ''}>
                <div className="flex items-center gap-4 px-5 py-4">
                  <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-cin bg-cyan/10 text-cyan">
                    <ClipboardCheck size={19} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-display text-base font-extrabold text-text">{q.title}</div>
                    <div className="truncate text-[12px] font-semibold text-text3">
                      {courseTitle(q.courseSlug)} · after lesson {q.sectionId}: {lessonTitle(q.courseSlug, q.sectionId)}
                    </div>
                  </div>
                  <Badge tone="violet">{q.questions.length} Q</Badge>
                  <Badge tone="teal">Pass {q.passingScorePct}%</Badge>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
