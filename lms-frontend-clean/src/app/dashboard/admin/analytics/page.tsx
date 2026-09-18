import type { Metadata } from 'next';

import { AnalyticsClient } from '@/components/dashboard/hr/analytics/AnalyticsClient';
import { summarizeEmployee, type EmployeeRecord } from '@/data/employees';
import type { Course } from '@/data/courses';
import type { QuizStatRow, VelocityPoint } from '@/data/analytics';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Analytics' };

export default async function AdminAnalyticsPage() {
  // Same org-wide analytics HR sees. Admin has no per-employee route, so
  // at-risk rows render without drill-down links (no employeeBasePath).
  const [employees, courses, velocity, quizStats] = await Promise.all([
    serverGet<EmployeeRecord[]>('/employees'),
    serverGet<Course[]>('/courses'),
    serverGet<VelocityPoint[]>('/analytics/velocity'),
    serverGet<QuizStatRow[]>('/analytics/quiz-stats'),
  ]);
  const summaries = employees.map((e) => summarizeEmployee(e, courses));
  const departments = Array.from(new Set(employees.map((e) => e.department))).sort();

  return (
    <AnalyticsClient
      summaries={summaries}
      departments={departments}
      velocity={velocity}
      quizStats={quizStats}
    />
  );
}
