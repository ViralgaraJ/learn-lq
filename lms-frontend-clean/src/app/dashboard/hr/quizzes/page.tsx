import type { Metadata } from 'next';

import { HRQuizzesClient } from '@/components/dashboard/hr/HRQuizzesClient';
import type { QuizAdminRow } from '@/lib/services';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Quizzes' };

export default async function HRQuizzesPage() {
  const quizzes = await serverGet<QuizAdminRow[]>('/quizzes/company-overview');
  return <HRQuizzesClient quizzes={quizzes} />;
}
