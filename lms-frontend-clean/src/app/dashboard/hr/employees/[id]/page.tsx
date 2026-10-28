'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, CalendarClock, ChevronRight, Mail, Pencil, Power, RotateCcw, Send, Trash2, UserX } from 'lucide-react';

import { Avatar, Badge, Button, Card, Field, Input, ProgressBar, Select, type BadgeTone } from '@/components/ui';
import { EmployeeScheduleClient } from '@/components/dashboard/hr/EmployeeScheduleClient';
import { UserDevicesPanel } from '@/components/dashboard/shared/DeviceSessions';
import { employeeCourseStart, summarizeEmployee, type EmployeeCourseProgress, type EmployeeRecord } from '@/data/employees';
import { buildSectionViews, type Course } from '@/data/courses';
import { ApiError, courseApi, departmentApi, employeeApi, type EmployeeChanges } from '@/lib/services';
import { BreadcrumbLabel } from '@/components/layout/BreadcrumbLabel';
import { parseDate } from '@/lib/utils';

type AccountStatus = 'ACTIVE' | 'PENDING' | 'INACTIVE';
const ACCOUNT_LABEL: Record<AccountStatus, string> = { ACTIVE: 'Active', PENDING: 'Invited', INACTIVE: 'Inactive' };
const ACCOUNT_TONE: Record<AccountStatus, BadgeTone> = { ACTIVE: 'teal', PENDING: 'amber', INACTIVE: 'neutral' };
const PACE: Record<EmployeeCourseProgress['pace'], { label: string; tone: BadgeTone }> = {
  'behind': { label: 'Behind', tone: 'rose' },
  'on-pace': { label: 'On pace', tone: 'teal' },
  'not-started': { label: 'Not started', tone: 'neutral' },
  'locked': { label: 'Not open yet', tone: 'neutral' },
  'complete': { label: 'Complete', tone: 'amber' },
};
const shortDate = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const shortDay = (iso: string) => shortDate(parseDate(iso));
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** The one line HR needs per course: what's overdue, what's due next, or when it opens. */
function nextStep(employee: EmployeeRecord, course: Course, slot: EmployeeCourseProgress): string {
  if (slot.pace === 'complete') return `All ${slot.total} lessons finished`;
  const start = employeeCourseStart(employee, course);
  if (start === null) return 'Opens when the previous series is finished';
  const views = buildSectionViews(course, new Date(), { startDate: start });
  const current = views[slot.completed];
  if (!current) return '';
  if (current.status === 'locked') return `Opens ${shortDate(current.unlockAt)}`;
  if (current.status === 'overdue') {
    return `Lesson ${slot.completed + 1} “${current.title}” is ${plural(current.daysOverdue ?? 0, 'day')} overdue`
      + (slot.overdueCount > 1 ? ` (${slot.overdueCount} lessons overdue in total)` : '');
  }
  return `Next: lesson ${slot.completed + 1} “${current.title}”, due ${shortDate(current.deadlineAt)}`;
}

export default function HREmployeeDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [employee, setEmployee] = useState<EmployeeRecord | null | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [courses, setCourses] = useState<Course[] | null>(null);
  const [busy, setBusy] = useState<'toggle' | 'invite' | 'delete' | 'edit' | null>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = () => employeeApi.get(params.id)
    .then((e) => { setEmployee(e); setLoadError(null); })
    .catch((e) => {
      // 404: no such employee; 403: someone in another company; 400: a malformed id.
      if (e instanceof ApiError && [400, 403, 404].includes(e.status)) setEmployee(null);
      else setLoadError(e instanceof ApiError ? e.message : 'Couldn’t load this employee.');
    });
  useEffect(() => {
    load();
    courseApi.list().then(setCourses).catch(() => setCourses([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.id]);

  const back = (
    <Link href="/dashboard/hr/employees" className="inline-flex items-center gap-2 text-[12.5px] font-bold text-cyan hover:underline">
      <ArrowLeft size={13} /> Back to employees
    </Link>
  );
  if (loadError) {
    return (
      <div className="space-y-5 py-1">
        {back}
        <Card padding="lg" className="text-center">
          <p className="flex items-center justify-center gap-2 text-sm font-semibold text-rose"><AlertCircle size={15} />{loadError}</p>
          <Button size="sm" variant="secondary" className="mt-4" onClick={() => { setLoadError(null); setEmployee(undefined); load(); }}>
            <RotateCcw size={14} /> Try again
          </Button>
        </Card>
      </div>
    );
  }
  if (employee === undefined) {
    return <div className="space-y-5 py-1">{back}<Card padding="lg" className="text-center text-sm font-semibold text-text2">Loading…</Card></div>;
  }
  if (employee === null) {
    return (
      <div className="space-y-5 py-1">
        {back}
        <Card padding="lg" className="flex flex-col items-center py-12 text-center">
          <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-cin border border-border bg-cyan-dimmer text-text3"><UserX size={22} /></span>
          <p className="font-display text-[15px] font-extrabold text-text">Employee not found</p>
          <p className="mt-1 max-w-sm text-[12.5px] font-medium text-text3">
            They may have been deleted, or the link is wrong. Find them from the employee list instead.
          </p>
        </Card>
      </div>
    );
  }

  const summary = summarizeEmployee(employee, courses ?? []);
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

  const saveDetails = (changes: EmployeeChanges) => act('edit', async () => {
    await employeeApi.update(employee.id, changes);
    setEditing(false);
    return `${changes.fullName ?? employee.fullName}'s details were saved.`;
  });

  const removeEmployee = () => act('delete', async () => {
    await employeeApi.remove(employee.id);
    router.push('/dashboard/hr/employees');
    return `${employee.fullName} was deleted.`;
  });

  return (
    <div className="space-y-5 py-1">
      <BreadcrumbLabel text={employee.fullName} />
      {back}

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
        <Avatar name={employee.fullName} src={employee.avatarUrl} size="lg" className="h-20 w-20 text-xl" />
        <div className="min-w-0 flex-1 text-center sm:text-left">
          <div className="flex flex-wrap items-center justify-center gap-2.5 sm:justify-start">
            <h1 className="truncate font-display text-[26px] font-extrabold tracking-tight text-text">{employee.fullName}</h1>
            <Badge tone={ACCOUNT_TONE[account]} dot>{ACCOUNT_LABEL[account]}</Badge>
          </div>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-3 text-sm font-semibold text-text2 sm:justify-start">
            <span>{employee.department}</span>
            <span className="inline-flex items-center gap-1.5"><Mail size={12} /> {employee.email}</span>
            <span className="inline-flex items-center gap-1.5"><CalendarClock size={12} /> Joined {shortDay(employee.joinedAt)}</span>
            <span className="inline-flex items-center gap-1.5"><CalendarClock size={12} /> Program started {shortDay(employee.programStartDate ?? employee.joinedAt)}</span>
          </div>
        </div>
        {!editing && !employee.awaitingApproval && (
          <Button size="sm" variant="secondary" onClick={() => { setError(null); setEditing(true); }}>
            <Pencil size={14} /> Edit details
          </Button>
        )}
        <div className="text-center sm:text-right">
          <div className="font-display text-[32px] font-extrabold leading-none tracking-tight text-text">{summary.overallPercent}%</div>
          <div className="mt-1.5 text-[11px] font-bold uppercase tracking-wider text-text3">Overall</div>
          {summary.totalOverdue > 0 && <Badge tone="rose" dot className="mt-2">{plural(summary.totalOverdue, 'lesson')} overdue</Badge>}
        </div>
      </Card>

      {editing && (
        <EditDetailsCard employee={employee} saving={busy === 'edit'} onSave={saveDetails} onCancel={() => setEditing(false)} />
      )}

      <Card padding="none">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
          <h2 className="font-display text-[15px] font-extrabold text-text">Series progress</h2>
          <span className="text-[12px] font-bold text-text3">Deadlines follow the program start date below</span>
        </div>
        {courses === null ? (
          <p className="px-5 py-10 text-center text-[13px] font-semibold text-text3">Loading series…</p>
        ) : summary.perCourse.length === 0 ? (
          <p className="px-5 py-10 text-center text-[13px] font-semibold text-text3">No series are assigned to your company yet.</p>
        ) : (
          <ul>
            {[...summary.perCourse]
              .sort((a, b) => (b.pace === 'behind' ? 1 : 0) - (a.pace === 'behind' ? 1 : 0))
              .map((slot, i, all) => {
                const course = courses.find((c) => c.slug === slot.courseSlug)!;
                const pace = PACE[slot.pace];
                return (
                  <li key={slot.courseSlug} className={i < all.length - 1 ? 'border-b border-border' : ''}>
                    <Link href={`/dashboard/hr/series/${slot.courseSlug}`}
                      className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-5 py-3.5 transition-colors hover:bg-cyan-dimmer sm:grid-cols-[minmax(0,1fr)_180px_104px_16px]">
                      <div className="min-w-0">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-text3">Phase {course.phase}</div>
                        <div className="truncate text-[13.5px] font-bold text-text">{slot.courseTitle}</div>
                        <div className={`mt-0.5 truncate text-[12px] font-semibold ${slot.pace === 'behind' ? 'text-rose' : 'text-text3'}`}>
                          {nextStep(employee, course, slot)}
                        </div>
                      </div>
                      <div className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto">
                        <div className="mb-1 flex justify-between text-[11.5px] font-bold tabular-nums text-text2">
                          <span>{slot.completed}/{slot.total} lessons</span><span>{slot.percent}%</span>
                        </div>
                        <ProgressBar value={slot.percent} />
                      </div>
                      <div className="flex justify-end"><Badge tone={pace.tone}>{pace.label}</Badge></div>
                      <ChevronRight size={16} className="hidden text-text3 sm:block" aria-hidden />
                    </Link>
                  </li>
                );
              })}
          </ul>
        )}
      </Card>

      <EmployeeScheduleClient employeeId={employee.id} joinedAt={employee.joinedAt} onSaved={load} />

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

/**
 * HR edits the name, department and joined date. The email is the sign-in identity, so it
 * isn't editable here; the program start has its own card, as moving it moves the schedule.
 */
function EditDetailsCard({ employee, saving, onSave, onCancel }: {
  employee: EmployeeRecord;
  saving: boolean;
  onSave: (changes: EmployeeChanges) => void;
  onCancel: () => void;
}) {
  const [fullName, setFullName] = useState(employee.fullName);
  const [department, setDepartment] = useState(employee.department ?? '');
  const [joinedAt, setJoinedAt] = useState(employee.joinedAt.slice(0, 10));
  const [departments, setDepartments] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    departmentApi.list().then(setDepartments).catch(() => setDepartments([]));
  }, []);

  const name = fullName.trim();
  const changes: EmployeeChanges = {};
  if (name !== employee.fullName) changes.fullName = name;
  if (department && department !== employee.department) changes.department = department;
  if (joinedAt && joinedAt !== employee.joinedAt.slice(0, 10)) changes.joinedAt = joinedAt;
  const changed = Object.keys(changes).length > 0;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.length < 2 || name.length > 100) return setError('Name must be 2 to 100 characters.');
    setError(null);
    onSave(changes);
  };

  return (
    <Card padding="lg">
      <form onSubmit={submit} className="space-y-4">
        <h2 className="font-display text-[15px] font-extrabold text-text">Edit details</h2>
        {error && <p role="alert" className="text-[12.5px] font-semibold text-rose">{error}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name">
            <Input value={fullName} maxLength={100} onChange={(e) => setFullName(e.target.value)} />
          </Field>
          <Field label="Department">
            <Select value={department} onChange={(e) => setDepartment(e.target.value)} aria-label="Department">
              {departments === null && <option value={department}>{department || 'Loading…'}</option>}
              {departments?.map((d) => <option key={d} value={d}>{d}</option>)}
            </Select>
          </Field>
          <Field label="Joined date" hint="When they joined the company. Their program start is set below.">
            <Input type="date" value={joinedAt} onChange={(e) => setJoinedAt(e.target.value)} />
          </Field>
        </div>
        <p className="text-[12px] font-medium text-text3">
          The email ({employee.email}) can only be changed by the employee from their profile, or by an admin.
        </p>
        <div className="flex gap-2">
          <Button type="submit" size="sm" loading={saving} disabled={!changed || saving}>Save</Button>
          <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={onCancel}>Cancel</Button>
        </div>
      </form>
    </Card>
  );
}
