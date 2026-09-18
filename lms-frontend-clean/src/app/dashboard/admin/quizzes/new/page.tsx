import type { Metadata } from 'next';

import { QuizFormClient } from '@/components/dashboard/admin/QuizFormClient';

export const metadata: Metadata = { title: 'New Quiz' };

export default function NewQuizPage() {
  return <QuizFormClient mode="create" />;
}
