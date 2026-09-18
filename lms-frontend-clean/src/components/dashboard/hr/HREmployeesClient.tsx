'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, Plus, X } from 'lucide-react';

import { Avatar, Badge, Button, Card, Field, IconButton, Input, PageHeader, ProgressBar, Select, type BadgeTone } from '@/components/ui';
import { summarizeEmployee, type EmployeeRecord, type EmployeeSummary } from '@/data/employees';
import type { Course } from '@/data/courses';
import { courseApi, departmentApi, employeeApi } from '@/lib/services';

const STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  'on-pace': { label: 'On pace', tone: 'teal' },
  'at-risk': { label: 'At risk', tone: 'rose' },
  'completed-all': { label: 'Completed', tone: 'amber' },
};

export function HREmployeesClient() {
  const [employees, setEmployees] = useState<EmployeeRecord[] | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = () => employeeApi.list().then(setEmployees);
  useEffect(() => {
    load();
    courseApi.list().then(setCourses);
  }, []);

  const summaries = useMemo<EmployeeSummary[]>(
    () => (employees ?? []).map((e) => summarizeEmployee(e, courses)).sort((a, b) => b.totalOverdue - a.totalOverdue),
    [employees, courses],
  );

  return (
    <div className="space-y-5 py-1">
      <PageHeader
        title="Employees"
        subtitle="Roster sorted by overdue sections — click any row to drill into per-course progress."
        actions={
          <Button onClick={() => setModalOpen(true)}><Plus size={15} /> Add employee</Button>
        }
      />

      {notice && (
        <div className="flex items-center gap-3 rounded-cin-lg border border-teal/30 bg-teal/10 px-4 py-3 text-sm font-semibold text-teal">
          <p className="flex-1">{notice}</p>
          <button onClick={() => setNotice(null)} className="text-teal/70 hover:text-teal" aria-label="Dismiss">✕</button>
        </div>
      )}

      <Card padding="none">
        <div className="hidden grid-cols-[2fr_1fr_1fr_1fr_auto] gap-4 border-b border-border px-5 py-3 text-[10.5px] font-extrabold uppercase tracking-wider text-text3 md:grid">
          <span>Employee</span><span>Department</span><span>Overall progress</span><span>Status</span><span />
        </div>
        {employees === null ? (
          <p className="px-5 py-6 text-center text-sm font-semibold text-text2">Loading…</p>
        ) : (
          <ul>
            {summaries.map((summary, idx) => (
              <li key={summary.employee.id} className={idx < summaries.length - 1 ? 'border-b border-border' : ''}>
                <EmployeeRow summary={summary} />
              </li>
            ))}
          </ul>
        )}
      </Card>

      {modalOpen && <AddEmployeeModal onClose={() => setModalOpen(false)} onCreated={(email) => { setModalOpen(false); load(); setNotice(`Invitation email sent to ${email}. They'll set their password from the link.`); }} />}
    </div>
  );
}

function EmployeeRow({ summary }: { summary: EmployeeSummary }) {
  const status = STATUS[summary.status];
  const tone = summary.status === 'at-risk' ? 'amber' : summary.status === 'completed-all' ? 'teal' : 'cyan';
  return (
    <Link href={`/dashboard/hr/employees/${summary.employee.id}`}
      className="grid grid-cols-[1fr_auto] items-center gap-4 px-5 py-3.5 transition-colors hover:bg-cyan-dimmer md:grid-cols-[2fr_1fr_1fr_1fr_auto]">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={summary.employee.fullName} size="sm" tone={tone} />
        <div className="min-w-0">
          <div className="truncate text-[13px] font-bold text-text">{summary.employee.fullName}</div>
          <div className="truncate text-[11.5px] font-semibold text-text3">{summary.employee.email}</div>
        </div>
      </div>
      <div className="hidden text-[12.5px] font-semibold text-text2 md:block">{summary.employee.department}</div>
      <div className="hidden md:block">
        <div className="mb-1 flex items-center gap-2 text-[12px] font-bold text-text2">
          <span className="font-display text-[14px] font-extrabold text-text">{summary.overallPercent}%</span>
          {summary.totalOverdue > 0 && <span className="text-rose">· {summary.totalOverdue} overdue</span>}
        </div>
        <ProgressBar value={summary.overallPercent} className="h-1.5" />
      </div>
      <div className="hidden md:block"><Badge tone={status.tone}>{status.label}</Badge></div>
      <ChevronRight size={15} className="text-text3" />
    </Link>
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function AddEmployeeModal({ onClose, onCreated }: { onClose: () => void; onCreated: (email: string) => void }) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('');
  const [joinedAt, setJoinedAt] = useState(new Date().toISOString().slice(0, 10));
  const [departments, setDepartments] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    departmentApi.list().then((d) => { setDepartments(d); setDepartment((cur) => cur || d[0] || ''); });
  }, []);

  const submit = async () => {
    if (!fullName.trim()) return setError('Enter the full name.');
    if (!EMAIL_RE.test(email)) return setError('Enter a valid email.');
    if (!department) return setError('Pick a department.');
    setError(null);
    setSaving(true);
    await employeeApi.create({ fullName, email, department, joinedAt });
    setSaving(false);
    onCreated(email);
  };

  return (
    <div role="dialog" aria-modal className="fixed inset-0 z-50 flex items-center justify-center bg-void/70 p-6 backdrop-blur-sm" onClick={onClose}>
      <Card glow padding="none" className="w-full max-w-[460px] animate-panel-in" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-border px-6 py-5">
          <div>
            <h3 className="font-display text-lg font-extrabold text-text">Add employee</h3>
            <p className="mt-0.5 text-[12.5px] font-medium text-text2">They&apos;ll appear in the roster and analytics.</p>
          </div>
          <IconButton aria-label="Close" onClick={onClose}><X size={16} /></IconButton>
        </div>
        <div className="space-y-4 px-6 py-5">
          {error && <div className="rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">{error}</div>}
          <Field label="Full name"><Input placeholder="Jane Smith" value={fullName} onChange={(e) => setFullName(e.target.value)} /></Field>
          <Field label="Work email"><Input type="email" placeholder="jane@company.com" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Department">
              <Select value={department} onChange={(e) => setDepartment(e.target.value)}>
                {departments.length === 0 && <option value="">No departments</option>}
                {departments.map((d) => <option key={d} value={d}>{d}</option>)}
              </Select>
            </Field>
            <Field label="Program start / join date">
              <Input type="date" value={joinedAt} onChange={(e) => setJoinedAt(e.target.value)} />
            </Field>
          </div>
          <div className="flex gap-2.5 pt-1">
            <Button type="button" variant="secondary" className="w-full" onClick={onClose}>Cancel</Button>
            <Button type="button" className="w-full" loading={saving} disabled={saving} onClick={submit}>
              {!saving && <Plus size={15} />} Add employee
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
