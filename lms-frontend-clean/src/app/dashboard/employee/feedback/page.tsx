import type { Metadata } from 'next';
import { MyFeedbackClient } from '@/components/dashboard/employee/feedback/MyFeedbackClient';

export const metadata: Metadata = { title: 'My Feedback' };

export default function EmployeeFeedbackPage() {
  return <MyFeedbackClient />;
}
