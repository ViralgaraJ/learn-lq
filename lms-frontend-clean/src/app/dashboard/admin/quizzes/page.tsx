'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ClipboardCheck, Pencil, Plus, Trash2 } from 'lucide-react';

import { Badge, Button, Card, IconButton, PageHeader } from '@/components/ui';
import type { Course } from '@/data/courses';
import type { QuizDef } from '@/data/quizzes';
import { courseApi, quizApi } from '@/lib/services';

export default function AdminQuizzesPage() {
  const [quizzes, setQuizzes] = useState<QuizDef[] | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [error, setError] = useState<string | null>(null);

  const courseTitle = (slug: string) => courses.find((c) => c.slug === slug)?.title ?? slug;
  const lessonTitle = (slug: string, id: number) =>
    courses.find((c) => c.slug === slug)?.sections.find((s) => s.id === id)?.title ?? `Lesson ${id}`;

  const load = () => {
    setError(null);
    quizApi
      .list()
      .then(setQuizzes)
      .catch((e) => {
        // Never leave the page stuck on "Loading…": surface the failure so the
        // user can retry (e.g. after a session/token issue) instead of hanging.
        setQuizzes([]);
        setError(e instanceof Error ? e.message : 'Failed to load quizzes.');
      });
  };
  useEffect(() => {
    load();
    courseApi.list().then(setCourses).catch(() => setCourses([]));
  }, []);

  const handleDelete = async (id: string) => {
    await quizApi.remove(id);
    load();
  };

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="Quizzes"
        subtitle="Author MCQ quizzes and attach each to a lesson. Employees must pass to continue."
        actions={
          <Link href="/dashboard/admin/quizzes/new"
            className="inline-flex h-11 items-center gap-2 rounded-cin-lg bg-gradient-to-r from-cyan to-violet px-6 font-display font-bold text-white shadow-glow transition-all hover:from-cyan/90 hover:to-violet/90 hover:shadow-glow-lg">
            <Plus size={18} /> New quiz
          </Link>
        }
      />

      {error && (
        <Card padding="lg" className="flex flex-col items-center gap-3 border-rose/30 py-8 text-center">
          <p className="font-display text-base font-extrabold text-rose">Couldn’t load quizzes</p>
          <p className="text-[13px] font-medium text-text2">{error}</p>
          <Button onClick={load}>Retry</Button>
        </Card>
      )}

      {quizzes === null ? (
        <Card padding="lg" className="text-center text-sm font-semibold text-text2">Loading…</Card>
      ) : error ? null : quizzes.length === 0 ? (
        <Card padding="lg" className="flex flex-col items-center gap-3 py-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-cin border border-border2 bg-cyan/10 text-cyan"><ClipboardCheck size={24} /></div>
          <p className="font-display text-lg font-extrabold text-text">No quizzes yet</p>
          <p className="text-[13px] font-medium text-text2">Create your first quiz and attach it to a lesson.</p>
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
                    <div className="font-display text-base font-extrabold text-text truncate">{q.title}</div>
                    <div className="text-[12px] font-semibold text-text3 truncate">
                      {courseTitle(q.courseSlug)} · after lesson {q.sectionId}: {lessonTitle(q.courseSlug, q.sectionId)}
                    </div>
                  </div>
                  <Badge tone="violet">{q.questions.length} Q</Badge>
                  <Badge tone="teal">Pass {q.passingScorePct}%</Badge>
                  <Link href={`/dashboard/admin/quizzes/${q.id}`}>
                    <IconButton aria-label="Edit quiz"><Pencil size={15} /></IconButton>
                  </Link>
                  <IconButton aria-label="Delete quiz" onClick={() => handleDelete(q.id)} className="text-rose/70 hover:text-rose">
                    <Trash2 size={15} />
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
