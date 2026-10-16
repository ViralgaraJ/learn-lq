import type { Metadata } from 'next';

import { AdminFeedbackClient } from '@/components/dashboard/admin/feedback/AdminFeedbackClient';
import { FEEDBACK_PAGE_SIZE, feedbackQueryString, type FeedbackPage, type FeedbackStatus, type FeedbackSummary } from '@/lib/services/feedback';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Feedback' };
export const dynamic = 'force-dynamic';

interface CompanyApiRow { id: string; name: string }

export default async function AdminFeedbackPage() {
  const [summary, companies] = await Promise.all([
    serverGet<FeedbackSummary>('/feedback/summary'),
    serverGet<CompanyApiRow[]>('/companies'),
  ]);
  // Open on the "New" queue while there is something in it.
  const initialStatus: FeedbackStatus | undefined = summary.newCount > 0 ? 'NEW' : undefined;
  const firstPage = await serverGet<FeedbackPage>(`/feedback${feedbackQueryString({ status: initialStatus, size: FEEDBACK_PAGE_SIZE })}`);
  return (
    <AdminFeedbackClient
      initialSummary={summary}
      initialPage={firstPage}
      initialStatus={initialStatus}
      companies={companies.map((c) => ({ id: c.id, name: c.name })).sort((a, b) => a.name.localeCompare(b.name))}
    />
  );
}
