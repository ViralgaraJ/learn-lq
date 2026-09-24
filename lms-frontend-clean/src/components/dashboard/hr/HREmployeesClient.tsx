'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertOctagon, Check, ChevronLeft, ChevronRight, Download, Inbox, Plus, Search, Send, Upload, UserCheck, UserPlus, Users, X,
} from 'lucide-react';

import {
  Avatar, Badge, Button, Card, Field, IconButton, Input, PageHeader, ProgressBar, Select, StatCard, type BadgeTone,
} from '@/components/ui';
import { summarizeEmployee, type EmployeeRecord, type EmployeeSummary } from '@/data/employees';
import type { Course } from '@/data/courses';
import { accessRequestApi, ApiError, courseApi, departmentApi, employeeApi, type BulkImportResult } from '@/lib/services';
import { cn, localDateString } from '@/lib/utils';

const PAGE_SIZE = 10;

type AccountStatus = 'ACTIVE' | 'PENDING' | 'INACTIVE';
type StatusTab = 'ALL' | AccountStatus | 'REQUESTS';
type Sort = 'OVERDUE' | 'NAME' | 'PROGRESS' | 'JOINED';

function ago(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins || 1}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  return days < 30 ? `${days}d ago` : new Date(iso).toLocaleDateString();
}

const PACE: Record<EmployeeSummary['status'], { label: string; tone: BadgeTone }> = {
  'on-pace': { label: 'On pace', tone: 'teal' },
  'at-risk': { label: 'At risk', tone: 'rose' },
  'completed-all': { label: 'Completed', tone: 'amber' },
};
const ACCOUNT_LABEL: Record<AccountStatus, string> = { ACTIVE: 'Active', PENDING: 'Invited', INACTIVE: 'Inactive' };
const ACCOUNT_TONE: Record<AccountStatus, BadgeTone> = { ACTIVE: 'teal', PENDING: 'amber', INACTIVE: 'neutral' };

function exportCsv(rows: EmployeeSummary[]) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const head = ['Name', 'Email', 'Department', 'Account status', 'Overall progress %', 'Overdue lessons', 'Joined'];
  const lines = rows.map((s) => [
    s.employee.fullName, s.employee.email, s.employee.department,
    ACCOUNT_LABEL[(s.employee.status ?? 'ACTIVE') as AccountStatus], s.overallPercent, s.totalOverdue,
    s.employee.joinedAt,
  ].map(esc).join(','));
  const blob = new Blob([[head.map(esc).join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `employees-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function HREmployeesClient({ initialTab }: { initialTab?: 'REQUESTS' }) {
  const [employees, setEmployees] = useState<EmployeeRecord[] | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [reqBusy, setReqBusy] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [dept, setDept] = useState('ALL');
  const [statusTab, setStatusTab] = useState<StatusTab>(initialTab ?? 'ALL');
  const [sort, setSort] = useState<Sort>('OVERDUE');
  const [page, setPage] = useState(1);

  const load = () => employeeApi.list().then(setEmployees);
  useEffect(() => {
    load();
    courseApi.list().then(setCourses);
  }, []);

  // A self-registration is a User row (role EMPLOYEE) with awaitingApproval — it
  // isn't a real roster member yet, so it's kept out of the normal roster and
  // its stats, and only surfaced under the Requests tab.
  const roster = useMemo(() => (employees ?? []).filter((e) => !e.awaitingApproval), [employees]);
  const requests = useMemo(() => (employees ?? []).filter((e) => e.awaitingApproval), [employees]);

  const summaries = useMemo<EmployeeSummary[]>(
    () => roster.map((e) => summarizeEmployee(e, courses)),
    [roster, courses],
  );

  const departments = useMemo(
    () => Array.from(new Set(roster.map((e) => e.department).filter(Boolean))).sort(),
    [roster],
  );

  const counts = useMemo(() => ({
    ALL: roster.length,
    ACTIVE: roster.filter((e) => (e.status ?? 'ACTIVE') === 'ACTIVE').length,
    PENDING: roster.filter((e) => e.status === 'PENDING').length,
    INACTIVE: roster.filter((e) => e.status === 'INACTIVE').length,
    REQUESTS: requests.length,
  }), [roster, requests]);
  const atRiskCount = summaries.filter((s) => s.status === 'at-risk').length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return summaries
      .filter((s) => {
        const e = s.employee;
        const matchSearch = !q
          || e.fullName.toLowerCase().includes(q)
          || e.email.toLowerCase().includes(q)
          || e.department.toLowerCase().includes(q);
        const matchDept = dept === 'ALL' || e.department === dept;
        const matchStatus = statusTab === 'ALL' || statusTab === 'REQUESTS' || (e.status ?? 'ACTIVE') === statusTab;
        return matchSearch && matchDept && matchStatus;
      })
      .sort((a, b) =>
        sort === 'NAME' ? a.employee.fullName.localeCompare(b.employee.fullName)
          : sort === 'PROGRESS' ? b.overallPercent - a.overallPercent
            : sort === 'JOINED' ? b.employee.joinedAt.localeCompare(a.employee.joinedAt)
              : b.totalOverdue - a.totalOverdue);
  }, [summaries, search, dept, statusTab, sort]);

  useEffect(() => { setPage(1); }, [search, dept, statusTab, sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const visible = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  const decide = async (r: EmployeeRecord, action: 'approve' | 'reject') => {
    if (action === 'reject' && !window.confirm(`Reject ${r.fullName}'s request? Their account will be deactivated.`)) return;
    setReqBusy(r.id);
    setNotice(null);
    try {
      await (action === 'approve' ? accessRequestApi.approve(r.id) : accessRequestApi.reject(r.id));
      setNotice(action === 'approve'
        ? `${r.fullName} approved. A set-password email was sent to ${r.email}.`
        : `${r.fullName}'s request was rejected.`);
      await load();
    } catch (e) {
      setNotice(e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setReqBusy(null);
    }
  };

  const tabs: { key: StatusTab; label: string; tone?: 'amber' }[] = [
    { key: 'ALL', label: 'All' },
    { key: 'ACTIVE', label: 'Active' },
    { key: 'PENDING', label: 'Invited' },
    { key: 'INACTIVE', label: 'Inactive' },
    { key: 'REQUESTS', label: 'Requests', tone: 'amber' },
  ];

  return (
    <div className="space-y-5 py-1">
      <PageHeader
        title="Employees"
        subtitle="Your company's roster — search, filter and drill into per-course progress."
        actions={
          <div className="flex gap-2.5">
            <Button variant="secondary" onClick={() => setImportOpen(true)}><Upload size={15} /> Import CSV</Button>
            <Button onClick={() => setModalOpen(true)}><Plus size={15} /> Add employee</Button>
          </div>
        }
      />

      {notice && (
        <div role="status" className="flex items-center gap-3 rounded-cin-lg border border-teal/30 bg-teal/10 px-4 py-3 text-sm font-semibold text-teal">
          <p className="flex-1">{notice}</p>
          <button onClick={() => setNotice(null)} className="text-teal/70 hover:text-teal" aria-label="Dismiss">✕</button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard icon={Users} tone="cyan" value={counts.ALL} label="Total employees" hint={`${departments.length} departments`} />
        <StatCard icon={UserCheck} tone="teal" value={counts.ACTIVE} label="Active accounts"
          hint={counts.ALL ? `${Math.round((counts.ACTIVE / counts.ALL) * 100)}% of roster` : undefined} />
        <StatCard icon={Send} tone="violet" value={counts.PENDING} label="Invited"
          hint={counts.PENDING ? 'Haven’t set a password yet' : 'No open invitations'} />
        <StatCard icon={UserPlus} tone="amber" value={counts.REQUESTS} label="Requests"
          hint={counts.REQUESTS ? 'Needs a decision' : 'All caught up'} />
        <StatCard icon={AlertOctagon} tone="rose" value={atRiskCount} label="At risk"
          hint={atRiskCount ? 'Have overdue lessons' : 'Nobody is behind'} />
      </div>

      <Card padding="none">
        {/* Toolbar */}
        <div className="space-y-3 border-b border-border px-5 py-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
            <div className="flex-1">
              <Input icon={Search} placeholder="Search name, email or department…" value={search}
                onChange={(e) => setSearch(e.target.value)} aria-label="Search employees" />
            </div>
            <Select value={dept} onChange={(e) => setDept(e.target.value)} className="lg:w-48" aria-label="Filter by department">
              <option value="ALL">All departments</option>
              {departments.map((d) => <option key={d} value={d}>{d}</option>)}
            </Select>
            <Select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="lg:w-44" aria-label="Sort employees">
              <option value="OVERDUE">Sort: Most overdue</option>
              <option value="PROGRESS">Sort: Progress</option>
              <option value="NAME">Sort: Name A–Z</option>
              <option value="JOINED">Sort: Newest</option>
            </Select>
            <Button variant="secondary" onClick={() => exportCsv(filtered)} disabled={filtered.length === 0} title="Download the filtered list as CSV">
              <Download size={15} /> Export
            </Button>
          </div>

          <div role="tablist" aria-label="Filter by account status" className="flex flex-wrap gap-1.5">
            {tabs.map((t) => {
              const active = statusTab === t.key;
              return (
                <button
                  key={t.key}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusTab(t.key)}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[12.5px] font-bold transition-colors',
                    active ? 'border-border2 bg-cyan-dim text-cyan' : 'border-border text-text3 hover:border-border2 hover:text-text2',
                  )}
                >
                  {t.label}
                  <span className={cn(
                    'rounded-full px-1.5 text-[11px] font-extrabold',
                    t.tone === 'amber' && counts[t.key] > 0 ? 'bg-amber text-black' : 'bg-cyan/10 text-text3',
                  )}>
                    {counts[t.key]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {statusTab === 'REQUESTS' ? (
          employees === null ? (
            <p className="px-5 py-8 text-center text-sm font-semibold text-text2">Loading…</p>
          ) : requests.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-5 py-14 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-cin border border-border bg-cyan-dimmer text-text3">
                <Inbox size={22} />
              </span>
              <p className="font-display text-[15px] font-extrabold text-text">No pending requests</p>
              <p className="text-[12.5px] font-medium text-text3">New sign-up requests for your company will appear here.</p>
            </div>
          ) : (
            <ul>
              {requests.map((r, i) => (
                <li key={r.id} className={cn('flex flex-wrap items-center gap-4 px-5 py-4', i < requests.length - 1 && 'border-b border-border')}>
                  <Avatar name={r.fullName} size="md" tone="amber" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-bold text-text">{r.fullName}</div>
                    <div className="truncate text-[12px] font-semibold text-text3">{r.email}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] font-semibold text-text3">
                      {r.department && <Badge tone="neutral">{r.department}</Badge>}
                      <span>Requested {ago(r.createdAt ?? r.joinedAt)}</span>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="danger" disabled={reqBusy === r.id} onClick={() => decide(r, 'reject')}>
                      <X size={14} /> Reject
                    </Button>
                    <Button size="sm" loading={reqBusy === r.id} disabled={reqBusy !== null && reqBusy !== r.id} onClick={() => decide(r, 'approve')}>
                      <Check size={14} /> Approve
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )
        ) : (
          <>
            <div className="hidden grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] gap-4 border-b border-border px-5 py-3 text-[10.5px] font-extrabold uppercase tracking-wider text-text3 md:grid">
              <span>Employee</span><span>Department</span><span>Overall progress</span><span>Learning</span><span>Account</span><span />
            </div>
            {employees === null ? (
              <p className="px-5 py-8 text-center text-sm font-semibold text-text2">Loading…</p>
            ) : visible.length === 0 ? (
              <p className="px-5 py-14 text-center text-sm font-semibold text-text3">
                {roster.length === 0 ? 'No employees yet. Add one to get started.' : 'No employees match these filters.'}
              </p>
            ) : (
              <ul>
                {visible.map((summary, idx) => (
                  <li key={summary.employee.id} className={idx < visible.length - 1 ? 'border-b border-border' : ''}>
                    <EmployeeRow summary={summary} />
                  </li>
                ))}
              </ul>
            )}

            {employees !== null && filtered.length > 0 && (
              <div className="flex items-center justify-between border-t border-border px-5 py-3">
                <p className="text-[12px] font-bold text-text3">
                  Showing {(current - 1) * PAGE_SIZE + 1}–{Math.min(current * PAGE_SIZE, filtered.length)} of {filtered.length}
                </p>
                {pages > 1 && (
                  <div className="flex items-center gap-1.5">
                    <IconButton aria-label="Previous page" className="h-8 w-8" disabled={current === 1} onClick={() => setPage(current - 1)}>
                      <ChevronLeft size={15} />
                    </IconButton>
                    <span className="px-2 text-[12px] font-bold text-text2">{current} / {pages}</span>
                    <IconButton aria-label="Next page" className="h-8 w-8" disabled={current === pages} onClick={() => setPage(current + 1)}>
                      <ChevronRight size={15} />
                    </IconButton>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </Card>

      {modalOpen && <AddEmployeeModal onClose={() => setModalOpen(false)} onCreated={(email) => { setModalOpen(false); load(); setNotice(`Invitation email sent to ${email}. They'll set their password from the link.`); }} />}
      {importOpen && <ImportCsvModal onClose={() => setImportOpen(false)} onImported={(result) => { load(); setNotice(`Imported ${result.created} employee${result.created === 1 ? '' : 's'}${result.skipped ? ` (${result.skipped} skipped — see details)` : ''}.`); }} />}
    </div>
  );
}

function EmployeeRow({ summary }: { summary: EmployeeSummary }) {
  const pace = PACE[summary.status];
  const tone = summary.status === 'at-risk' ? 'amber' : summary.status === 'completed-all' ? 'teal' : 'cyan';
  const account = (summary.employee.status ?? 'ACTIVE') as AccountStatus;
  return (
    <Link href={`/dashboard/hr/employees/${summary.employee.id}`}
      className="grid grid-cols-[1fr_auto] items-center gap-4 px-5 py-3.5 transition-colors hover:bg-cyan-dimmer md:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto]">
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
      <div className="hidden md:block"><Badge tone={pace.tone}>{pace.label}</Badge></div>
      <div className="hidden md:block"><Badge tone={ACCOUNT_TONE[account]} dot>{ACCOUNT_LABEL[account]}</Badge></div>
      <ChevronRight size={15} className="text-text3" />
    </Link>
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function AddEmployeeModal({ onClose, onCreated }: { onClose: () => void; onCreated: (email: string) => void }) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('');
  const [joinedAt, setJoinedAt] = useState(localDateString());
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

const CSV_TEMPLATE = 'fullName,email,department,joinedAt\nJane Smith,jane@company.com,Engineering,2026-01-15\n';

function downloadCsvTemplate() {
  const blob = new Blob([CSV_TEMPLATE], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'employee-import-template.csv';
  a.click();
  URL.revokeObjectURL(url);
}

function ImportCsvModal({ onClose, onImported }: { onClose: () => void; onImported: (result: BulkImportResult) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<BulkImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const submit = async () => {
    if (!file) return setError('Choose a CSV file first.');
    setError(null);
    setImporting(true);
    try {
      const res = await employeeApi.bulkImport(file);
      setResult(res);
      onImported(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Import failed. Please try again.');
    } finally {
      setImporting(false);
    }
  };

  const failures = result?.rows.filter((r) => !r.created) ?? [];

  return (
    <div role="dialog" aria-modal className="fixed inset-0 z-50 flex items-center justify-center bg-void/70 p-6 backdrop-blur-sm" onClick={onClose}>
      <Card glow padding="none" className="w-full max-w-[520px] animate-panel-in" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-border px-6 py-5">
          <div>
            <h3 className="font-display text-lg font-extrabold text-text">Import employees from CSV</h3>
            <p className="mt-0.5 text-[12.5px] font-medium text-text2">Each row sends an invite, same as adding one at a time.</p>
          </div>
          <IconButton aria-label="Close" onClick={onClose}><X size={16} /></IconButton>
        </div>
        <div className="space-y-4 px-6 py-5">
          {error && <div className="rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">{error}</div>}

          {!result && (
            <>
              <p className="text-[12.5px] font-medium text-text2">
                Columns: <code className="rounded bg-cyan-dimmer px-1.5 py-0.5 text-[11.5px]">fullName, email, department, joinedAt</code> (joinedAt is optional — defaults to today). Header names like “Name” or “Date joined” work too, and dates
                can be 2025-09-15, 15/09/2025 or 15-Sep-2025.{' '}
                <button type="button" onClick={downloadCsvTemplate} className="font-bold text-cyan hover:underline">Download template</button>
              </p>
              <Field label="CSV file">
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  className="w-full rounded-cin border border-border bg-panel px-3 py-2.5 text-[13px] text-text2 file:mr-3 file:rounded-cin file:border-0 file:bg-cyan/15 file:px-3 file:py-1.5 file:text-[12.5px] file:font-bold file:text-cyan"
                />
              </Field>
            </>
          )}

          {result && (
            <div className="space-y-3">
              <div className="flex gap-3">
                <div className="flex-1 rounded-cin-lg border border-teal/30 bg-ok-dim px-4 py-3 text-center">
                  <div className="font-display text-xl font-extrabold text-teal">{result.created}</div>
                  <div className="text-[11px] font-bold uppercase tracking-wide text-teal/80">Created</div>
                </div>
                <div className="flex-1 rounded-cin-lg border border-amber/30 bg-amber/10 px-4 py-3 text-center">
                  <div className="font-display text-xl font-extrabold text-amber">{result.skipped}</div>
                  <div className="text-[11px] font-bold uppercase tracking-wide text-amber/80">Skipped</div>
                </div>
              </div>
              {failures.length > 0 && (
                <div className="max-h-56 overflow-y-auto rounded-cin border border-border">
                  <table className="w-full text-left text-[12px]">
                    <thead className="sticky top-0 bg-panel text-[10.5px] font-extrabold uppercase tracking-wide text-text3">
                      <tr><th className="px-3 py-2">Row</th><th className="px-3 py-2">Email</th><th className="px-3 py-2">Reason</th></tr>
                    </thead>
                    <tbody>
                      {failures.map((r) => (
                        <tr key={r.row} className="border-t border-border">
                          <td className="px-3 py-2 text-text3">{r.row}</td>
                          <td className="px-3 py-2 text-text2">{r.email ?? '—'}</td>
                          <td className="px-3 py-2 text-rose">{r.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          <div className="flex gap-2.5 pt-1">
            {result ? (
              <Button type="button" className="w-full" onClick={onClose}>Done</Button>
            ) : (
              <>
                <Button type="button" variant="secondary" className="w-full" onClick={onClose}>Cancel</Button>
                <Button type="button" className="w-full" loading={importing} disabled={importing || !file} onClick={submit}>
                  {!importing && <Upload size={15} />} Import
                </Button>
              </>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
