import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertOctagon, ArrowUpRight, BookOpen, GraduationCap, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { Avatar, Card, PageHeader, StatCard, type StatTone } from '@/components/ui';
import { rollupOrg, summarizeEmployee, type EmployeeRecord } from '@/data/employees';
import type { Course } from '@/data/courses';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'HR Dashboard' };

export default async function HRDashboardPage() {
  const [employees, courses] = await Promise.all([
    serverGet<EmployeeRecord[]>('/employees'),
    serverGet<Course[]>('/courses'),
  ]);
  const org = rollupOrg(employees, courses);
  const summaries = employees.map((employee) => summarizeEmployee(employee, courses));
  const atRisk = summaries.filter((s) => s.status === 'at-risk').sort((a, b) => b.totalOverdue - a.totalOverdue);
  const onPace = summaries.filter((s) => s.status === 'on-pace').slice(0, 5);

  const stats: { label: string; value: string; hint: string; icon: LucideIcon; tone: StatTone }[] = [
    { label: 'Total Employees', value: String(org.totalEmployees), hint: `${org.onPaceCount} on pace`, icon: Users, tone: 'cyan' },
    { label: 'Average Progress', value: `${org.averageProgress}%`, hint: 'Across all courses', icon: GraduationCap, tone: 'teal' },
    { label: 'At-Risk', value: String(org.atRiskCount), hint: `${org.totalOverdueSections} overdue sections`, icon: AlertOctagon, tone: 'rose' },
    { label: 'Completed All', value: String(org.completedAllCount), hint: 'Finished every course', icon: BookOpen, tone: 'amber' },
  ];

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="HR Dashboard"
        subtitle="Track team progress, upcoming releases, and at-risk employees across the curriculum."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <StatCard key={stat.label} icon={stat.icon} value={stat.value} label={stat.label} hint={stat.hint} tone={stat.tone} />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* At-risk employees */}
        <Card padding="none">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <h2 className="font-display text-[15px] font-extrabold text-text">At-risk employees</h2>
            <Link href="/dashboard/hr/employees" className="inline-flex items-center gap-1 text-[12px] font-extrabold text-cyan hover:underline">
              View all <ArrowUpRight size={11} />
            </Link>
          </div>
          {atRisk.length === 0 ? (
            <p className="px-5 py-6 text-center text-[13px] font-semibold text-text2">Nobody is overdue right now. 🎉</p>
          ) : (
            <ul>
              {atRisk.slice(0, 6).map((summary, idx) => (
                <li key={summary.employee.id} className={idx < Math.min(atRisk.length, 6) - 1 ? 'border-b border-border' : ''}>
                  <Link href={`/dashboard/hr/employees/${summary.employee.id}`} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-cyan-dimmer">
                    <Avatar name={summary.employee.fullName} size="sm" tone="amber" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-bold text-text">{summary.employee.fullName}</div>
                      <div className="text-[11.5px] font-semibold text-text3">{summary.employee.department}</div>
                    </div>
                    <span className="rounded-cin bg-rose/10 px-2 py-1 text-[10px] font-bold text-rose">{summary.totalOverdue} overdue</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* On-pace performers */}
        <Card padding="none">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <h2 className="font-display text-[15px] font-extrabold text-text">On-pace top performers</h2>
          </div>
          <ul>
            {onPace.map((summary, idx) => (
              <li key={summary.employee.id} className={idx < onPace.length - 1 ? 'border-b border-border' : ''}>
                <Link href={`/dashboard/hr/employees/${summary.employee.id}`} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-cyan-dimmer">
                  <Avatar name={summary.employee.fullName} size="sm" tone="teal" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-bold text-text">{summary.employee.fullName}</div>
                    <div className="text-[11.5px] font-semibold text-text3">{summary.employee.department}</div>
                  </div>
                  <span className="text-[12px] font-extrabold text-teal">{summary.overallPercent}%</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
