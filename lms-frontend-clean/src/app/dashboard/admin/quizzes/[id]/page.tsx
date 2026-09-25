'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

import { Card } from '@/components/ui';
import { QuizFormClient } from '@/components/dashboard/admin/QuizFormClient';
import type { QuizDef } from '@/data/quizzes';
import { quizApi } from '@/lib/services';
import { BreadcrumbLabel } from '@/components/layout/BreadcrumbLabel';

export default function EditQuizPage() {
  const params = useParams<{ id: string }>();
  const [quiz, setQuiz] = useState<QuizDef | null | undefined>(undefined);

  useEffect(() => {
    quizApi.get(params.id).then(setQuiz);
  }, [params.id]);

  if (quiz === undefined) {
    return <Card padding="lg" className="text-center text-sm font-semibold text-text2">Loading…</Card>;
  }
  if (quiz === null) {
    return <Card padding="lg" className="text-center text-sm font-semibold text-text2">Quiz not found.</Card>;
  }
  return (
    <>
      <BreadcrumbLabel text={quiz.title} />
      <QuizFormClient mode="edit" initial={quiz} />
    </>
  );
}
