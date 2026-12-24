import type { Metadata } from 'next';

import { AdminFeedbackClient } from '@/components/dashboard/admin/feedback/AdminFeedbackClient';
import { FEEDBACK_PAGE_SIZE, feedbackQueryString, type FeedbackPage, type FeedbackSummary } from '@/lib/services/feedback';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Feedback' };
export const dynamic = 'force-dynamic';

/** HR: their own company's feedback, read-only (the server scopes it by their token). */
export default async function HRFeedbackPage() {
  const [summary, firstPage] = await Promise.all([
    serverGet<FeedbackSummary>('/feedback/summary'),
    serverGet<FeedbackPage>(`/feedback${feedbackQueryString({ size: FEEDBACK_PAGE_SIZE })}`),
  ]);
  return (
    <AdminFeedbackClient
      initialSummary={summary}
      initialPage={firstPage}
      companies={[]}
      readOnly
      seriesBasePath="/dashboard/hr/series"
    />
  );
}
