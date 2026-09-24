'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, CalendarClock, Mail, Power, Send, Trash2 } from 'lucide-react';

import { Avatar, Badge, Button, Card, type BadgeTone } from '@/components/ui';
import { EmployeeScheduleClient } from '@/components/dashboard/hr/EmployeeScheduleClient';
import { UserDevicesPanel } from '@/components/dashboard/shared/DeviceSessions';
import { summarizeEmployee, type EmployeeRecord } from '@/data/employees';
import type { Course } from '@/data/courses';
import { ApiError, courseApi, employeeApi } from '@/lib/services';

type AccountStatus = 'ACTIVE' | 'PENDING' | 'INACTIVE';
const ACCOUNT_LABEL: Record<AccountStatus, string> = { ACTIVE: 'Active', PENDING: 'Invited', INACTIVE: 'Inactive' };
const ACCOUNT_TONE: Record<AccountStatus, BadgeTone> = { ACTIVE: 'teal', PENDING: 'amber', INACTIVE: 'neutral' };

export default function HREmployeeDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [employee, setEmployee] = useState<EmployeeRecord | null | undefined>(undefined);
  const [courses, setCourses] = useState<Course[]>([]);
  const [busy, setBusy] = useState<'toggle' | 'invite' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = () => employeeApi.get(params.id).then(setEmployee);
  useEffect(() => {
    load();
    courseApi.list().then(setCourses);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
  const account = (employee.status ?? 'ACTIVE') as AccountStatus;

  const act = async (kind: NonNullable<typeof busy>, task: () => Promise<string>) => {
    setBusy(kind);
    setError(null);
    try {
      const message = await task();
      setNotice(message);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setBusy(null);
    }
  };

  const resendInvite = () => act('invite', async () => {
    await employeeApi.resendInvite(employee.id);
    return `A new invitation was sent to ${employee.email}.`;
  });

  const toggleActive = () => {
    const activate = account !== 'ACTIVE';
    return act('toggle', async () => {
      await employeeApi.setStatus(employee.id, activate ? 'ACTIVE' : 'INACTIVE');
      return `${employee.fullName} ${activate ? 'reactivated' : 'deactivated'}.`;
    });
  };

  const removeEmployee = () => act('delete', async () => {
    await employeeApi.remove(employee.id);
    router.push('/dashboard/hr/employees');
    return `${employee.fullName} was deleted.`;
  });

  return (
    <div className="space-y-5 py-1">
      <Link href="/dashboard/hr/employees" className="inline-flex items-center gap-2 text-[12.5px] font-bold text-cyan hover:underline">
        <ArrowLeft size={13} /> Back to employees
      </Link>

      {notice && (
        <div role="status" className="flex items-center gap-3 rounded-cin-lg border border-teal/30 bg-teal/10 px-4 py-3 text-sm font-semibold text-teal">
          <p className="flex-1">{notice}</p>
          <button onClick={() => setNotice(null)} className="text-teal/70 hover:text-teal" aria-label="Dismiss">✕</button>
        </div>
      )}
      {error && (
        <div role="alert" className="flex gap-2.5 rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">
          <AlertCircle size={15} className="mt-0.5 shrink-0" />{error}
        </div>
      )}

      <Card glow padding="lg" className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
        <Avatar name={employee.fullName} size="lg" className="h-20 w-20 text-xl" />
        <div className="min-w-0 flex-1 text-center sm:text-left">
          <div className="flex flex-wrap items-center justify-center gap-2.5 sm:justify-start">
            <h1 className="truncate font-display text-[26px] font-extrabold tracking-tight text-text">{employee.fullName}</h1>
            <Badge tone={ACCOUNT_TONE[account]} dot>{ACCOUNT_LABEL[account]}</Badge>
          </div>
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

      {account !== 'PENDING' && (
        <Card padding="lg" className="space-y-3">
          <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-text2">Signed-in devices</h3>
          <UserDevicesPanel userId={employee.id} canEditLimit={false} />
        </Card>
      )}

      <Card padding="lg">
        <h3 className="mb-1 text-[12px] font-extrabold uppercase tracking-wider text-text2">Account</h3>

        {account === 'PENDING' ? (
          <div className="mt-2">
            <p className="text-[12.5px] font-medium leading-relaxed text-text3">
              {employee.email} hasn&apos;t set a password yet. Send a fresh link (valid for 7 days) if the first one expired or got lost.
            </p>
            <Button size="sm" variant="secondary" className="mt-3" loading={busy === 'invite'} disabled={busy !== null} onClick={resendInvite}>
              <Send size={14} /> Resend invitation
            </Button>
          </div>
        ) : (
          <div className="mt-2">
            <p className="text-[12.5px] font-medium leading-relaxed text-text3">
              {account === 'ACTIVE'
                ? 'They will no longer be able to sign in. Their progress is kept.'
                : 'Lets them sign in again.'}
            </p>
            <Button
              size="sm"
              variant={account === 'ACTIVE' ? 'danger' : 'secondary'}
              className="mt-3"
              loading={busy === 'toggle'}
              disabled={busy !== null}
              onClick={toggleActive}
            >
              <Power size={14} /> {account === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
            </Button>
          </div>
        )}

        <div className="mt-6 rounded-cin-lg border border-rose/30 bg-rose/[0.05] p-4">
          <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-rose">Delete employee</h3>
          <p className="mt-1 text-[12.5px] font-medium leading-relaxed text-text3">
            Permanently removes {employee.fullName} together with their progress, quiz attempts and notifications. This can&apos;t be undone.
          </p>
          {confirmDelete ? (
            <div className="mt-3 flex items-center gap-2">
              <Button size="sm" variant="danger" loading={busy === 'delete'} disabled={busy !== null} onClick={removeEmployee}>
                <Trash2 size={14} /> Yes, delete permanently
              </Button>
              <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => setConfirmDelete(false)}>Cancel</Button>
            </div>
          ) : (
            <Button size="sm" variant="danger" className="mt-3" disabled={busy !== null} onClick={() => setConfirmDelete(true)}>
              <Trash2 size={14} /> Delete employee
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
