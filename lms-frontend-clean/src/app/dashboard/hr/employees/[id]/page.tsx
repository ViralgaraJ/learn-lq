'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, CalendarClock, Mail } from 'lucide-react';

import { Avatar, Badge, Card } from '@/components/ui';
import { EmployeeScheduleClient } from '@/components/dashboard/hr/EmployeeScheduleClient';
import { summarizeEmployee, type EmployeeRecord } from '@/data/employees';
import type { Course } from '@/data/courses';
import { courseApi, employeeApi } from '@/lib/services';

export default function HREmployeeDetailPage() {
  const params = useParams<{ id: string }>();
  const [employee, setEmployee] = useState<EmployeeRecord | null | undefined>(undefined);
  const [courses, setCourses] = useState<Course[]>([]);

  useEffect(() => {
    employeeApi.get(params.id).then(setEmployee);
    courseApi.list().then(setCourses);
  }, [params.id]);

  if (employee === undefined) {
    return <Card padding="lg" className="text-center text-sm font-semibold text-text2">Loading…</Card>;
  }
  if (employee === null) {
    return (
      <div className="space-y-5 py-1">
        <Link href="/dashboard/hr/employees" className="inline-flex items-center gap-2 text-[12.5px] font-bold text-cyan hover:underline">
          <ArrowLeft size={13} /> Back to employees
        </Link>
        <Card padding="lg" className="text-center text-sm font-semibold text-text2">Employee not found.</Card>
      </div>
    );
  }

  const summary = summarizeEmployee(employee, courses);

  return (
    <div className="space-y-5 py-1">
      <Link href="/dashboard/hr/employees" className="inline-flex items-center gap-2 text-[12.5px] font-bold text-cyan hover:underline">
        <ArrowLeft size={13} /> Back to employees
      </Link>

      <Card glow padding="lg" className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
        <Avatar name={employee.fullName} size="lg" className="h-20 w-20 text-xl" />
        <div className="min-w-0 flex-1 text-center sm:text-left">
          <h1 className="truncate font-display text-[26px] font-extrabold tracking-tight text-text">{employee.fullName}</h1>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-3 text-sm font-semibold text-text2 sm:justify-start">
            <span>{employee.department}</span>
            <span className="inline-flex items-center gap-1.5"><Mail size={12} /> {employee.email}</span>
            <span className="inline-flex items-center gap-1.5"><CalendarClock size={12} /> Joined {new Date(employee.joinedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
          </div>
        </div>
        <div className="text-center sm:text-right">
          <div className="font-display text-[32px] font-extrabold leading-none tracking-tight text-text">{summary.overallPercent}%</div>
          <div className="mt-1.5 text-[11px] font-bold uppercase tracking-wider text-text3">Overall</div>
        </div>
      </Card>

      <EmployeeScheduleClient employeeId={employee.id} joinedAt={employee.joinedAt} />

      <Card padding="lg">
        <div className="text-[13px] font-semibold text-text2">
          HR users can view overall employee progress and risk status, but course-specific section details are not shown here.
        </div>
        {summary.totalOverdue > 0 && (
          <div className="mt-4"><Badge tone="rose">{summary.totalOverdue} overdue sections across courses</Badge></div>
        )}
      </Card>
    </div>
  );
}
