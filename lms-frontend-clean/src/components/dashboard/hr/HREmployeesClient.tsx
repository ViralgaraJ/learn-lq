'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  AlertOctagon, Check, ChevronLeft, ChevronRight, Download, Inbox, Plus, Search, Send, Upload, UserCheck, UserPlus, Users, X,
} from 'lucide-react';

import {
  Avatar, Badge, Button, Card, Field, IconButton, Input, PageHeader, ProgressBar, Select, StatCard, Modal, type BadgeTone,
} from '@/components/ui';
import { summaryOf, type EmployeeRecord, type EmployeeSummary } from '@/data/employees';
import {
  accessRequestApi, ApiError, departmentApi, employeeApi, seatApi, SEATS_EVENT,
  type BulkImportResult, type EmployeePage, type MySeats,
} from '@/lib/services';
import { SeatRequestModal, SeatUsageCard } from './EmployeeSeats';
import { cn, csvCell, formatDate, localDateString } from '@/lib/utils';

const PAGE_SIZE = 10;
const EXPORT_PAGE_SIZE = 100;
const NO_COUNTS: EmployeePage['counts'] = { ALL: 0, ACTIVE: 0, PENDING: 0, INACTIVE: 0, REQUESTS: 0 };

type AccountStatus = 'ACTIVE' | 'PENDING' | 'INACTIVE';
type StatusTab = 'ALL' | AccountStatus | 'REQUESTS';
type Sort = 'OVERDUE' | 'NAME' | 'PROGRESS' | 'JOINED';

function ago(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins || 1}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  return days < 30 ? `${days}d ago` : formatDate(iso);
}

const PACE: Record<EmployeeSummary['status'], { label: string; tone: BadgeTone }> = {
  'on-pace': { label: 'On pace', tone: 'teal' },
  'at-risk': { label: 'At risk', tone: 'rose' },
  'completed-all': { label: 'Completed', tone: 'amber' },
};
const ACCOUNT_LABEL: Record<AccountStatus, string> = { ACTIVE: 'Active', PENDING: 'Invited', INACTIVE: 'Inactive' };
const ACCOUNT_TONE: Record<AccountStatus, BadgeTone> = { ACTIVE: 'teal', PENDING: 'amber', INACTIVE: 'neutral' };

function exportCsv(rows: EmployeeSummary[]) {
  const esc = csvCell;
  const head = ['Name', 'Email', 'Department', 'Account status', 'Overall progress %', 'Overdue lessons', 'Joined', 'Program start'];
  const lines = rows.map((s) => [
    s.employee.fullName, s.employee.email, s.employee.department,
    ACCOUNT_LABEL[(s.employee.status ?? 'ACTIVE') as AccountStatus], s.overallPercent, s.totalOverdue,
    s.employee.joinedAt, s.employee.programStartDate ?? s.employee.joinedAt,
  ].map(esc).join(','));
  const blob = new Blob([[head.map(esc).join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `employees-${localDateString()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/** "1 department", "3 departments" (H8). */
export const departmentCountLabel = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'department' : 'departments'}`;

export function HREmployeesClient({ initialTab, openAdd = false }: { initialTab?: 'REQUESTS'; openAdd?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pageData, setPageData] = useState<EmployeePage | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  // "Add employee" elsewhere links here with ?action=add: open the form straight away.
  const [modalOpen, setModalOpen] = useState(openAdd);
  const [importOpen, setImportOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [reqBusy, setReqBusy] = useState<string | null>(null);
  const [seats, setSeats] = useState<MySeats | null>(null);
  const [seatModalOpen, setSeatModalOpen] = useState(false);

  const [search, setSearch] = useState('');
  // The search box is sent once typing pauses, not on every key.
  const [query, setQuery] = useState('');
  const [dept, setDept] = useState('ALL');
  const [statusTab, setStatusTab] = useState<StatusTab>(initialTab ?? 'ALL');
  const [sort, setSort] = useState<Sort>('OVERDUE');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const requestId = useRef(0);
  const load = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const data = await employeeApi.page({ q: query, tab: statusTab, department: dept, sort, page: page - 1, size: PAGE_SIZE });
      if (id !== requestId.current) return; // a newer request (filters changed meanwhile) wins
      // Past the last page (e.g. its last row was just approved away): step back to the last page with rows.
      const lastPage = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
      if (page > lastPage) { setPage(lastPage); return; }
      setPageData(data);
      setLoadError(null);
    } catch (e) {
      if (id !== requestId.current) return;
      setLoadError(e instanceof Error ? e.message : 'Could not load employees');
    }
  }, [query, statusTab, dept, sort, page]);
  useEffect(() => { load(); }, [load]);

  const loadSeats = () => seatApi.mine().then(setSeats).catch(() => {});
  useEffect(() => {
    loadSeats();
    window.addEventListener(SEATS_EVENT, loadSeats);
    return () => window.removeEventListener(SEATS_EVENT, loadSeats);
  }, []);
  // No seats left: adding is blocked by the server too; the card explains what to do.
  const full = seats !== null && seats.usage.remaining === 0;

  // Drop ?action=add once the form is open, so a refresh or Back doesn't reopen it.
  useEffect(() => {
    if (!searchParams.has('action')) return;
    const rest = new URLSearchParams(searchParams.toString());
    rest.delete('action');
    const query = rest.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [searchParams, pathname, router]);

  // A self-registration is a User row (role EMPLOYEE) with awaitingApproval: the server keeps it
  // out of the roster tabs and their stats, and only returns it under the Requests tab.
  const items = useMemo(() => pageData?.items ?? [], [pageData]);
  const visible = useMemo<EmployeeSummary[]>(() => items.map((e) => summaryOf(e)), [items]);
  const requests = statusTab === 'REQUESTS' ? items : [];
  const departments = pageData?.departments ?? [];
  const counts = pageData?.counts ?? NO_COUNTS;
  // Like the dashboard and analytics: only active accounts count as at risk (worked out on the server).
  const atRiskCount = pageData?.atRisk ?? 0;
  const total = pageData?.total ?? 0;

  useEffect(() => { setPage(1); }, [query, dept, statusTab, sort]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(page, pages);

  const exportAll = async () => {
    setExporting(true);
    setFailure(null);
    try {
      const rows: EmployeeRecord[] = [];
      for (let p = 0; ; p++) {
        const data = await employeeApi.page({ q: query, tab: statusTab, department: dept, sort, page: p, size: EXPORT_PAGE_SIZE });
        rows.push(...data.items);
        if (data.items.length < EXPORT_PAGE_SIZE || rows.length >= data.total) break;
      }
      exportCsv(rows.map((e) => summaryOf(e)));
    } catch (e) {
      setFailure(e instanceof ApiError ? e.message : 'Could not export the list');
    } finally {
      setExporting(false);
    }
  };

  const decide = async (r: EmployeeRecord, action: 'approve' | 'reject') => {
    if (action === 'reject' && !window.confirm(`Reject ${r.fullName}'s request? Their account will be deactivated.`)) return;
    setReqBusy(r.id);
    setNotice(null);
    setFailure(null);
    try {
      await (action === 'approve' ? accessRequestApi.approve(r.id) : accessRequestApi.reject(r.id));
      setNotice(action === 'approve'
        ? `${r.fullName} approved. A set-password email was sent to ${r.email}.`
        : `${r.fullName}'s request was rejected.`);
      await load();
      loadSeats();
    } catch (e) {
      setFailure(e instanceof ApiError ? e.message : 'Something went wrong');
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
        subtitle="Your company's roster — search, filter and drill into per-series progress."
        actions={
          <div className="flex gap-2.5">
            <Button variant="secondary" disabled={full} title={full ? 'No employee seats left' : undefined}
              onClick={() => setImportOpen(true)}><Upload size={15} /> Import CSV</Button>
            <Button disabled={full} title={full ? 'No employee seats left' : undefined}
              onClick={() => setModalOpen(true)}><Plus size={15} /> Add employee</Button>
          </div>
        }
      />

      {notice && (
        <div role="status" className="flex items-center gap-3 rounded-cin-lg border border-teal/30 bg-teal/10 px-4 py-3 text-sm font-semibold text-teal">
          <p className="flex-1">{notice}</p>
          <button onClick={() => setNotice(null)} className="text-teal/70 hover:text-teal" aria-label="Dismiss">✕</button>
        </div>
      )}

      {failure && (
        <div role="alert" className="flex items-center gap-3 rounded-cin-lg border border-rose/30 bg-rose/10 px-4 py-3 text-sm font-semibold text-rose">
          <p className="flex-1">{failure}</p>
          <button onClick={() => setFailure(null)} className="text-rose/70 hover:text-rose" aria-label="Dismiss">✕</button>
        </div>
      )}

      {seats && <SeatUsageCard seats={seats} onRequest={() => setSeatModalOpen(true)} onChanged={loadSeats} />}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard icon={Users} tone="cyan" value={counts.ALL} label="Total employees" hint={departmentCountLabel(departments.length)} />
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
            <Button variant="secondary" onClick={exportAll} loading={exporting} disabled={total === 0 || exporting} title="Download the filtered list as CSV">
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

        {loadError && (
          <p role="alert" className="border-b border-border px-5 py-3 text-sm font-semibold text-rose">{loadError}</p>
        )}
        {statusTab === 'REQUESTS' ? (
          pageData === null ? (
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
                  <Avatar name={r.fullName} src={r.avatarUrl} size="md" tone="amber" />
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
            {pageData === null ? (
              <p className="px-5 py-8 text-center text-sm font-semibold text-text2">Loading…</p>
            ) : visible.length === 0 ? (
              <p className="px-5 py-14 text-center text-sm font-semibold text-text3">
                {counts.ALL === 0 ? 'No employees yet. Add one to get started.' : 'No employees match these filters.'}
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
          </>
        )}
        {pageData !== null && total > 0 && (
          <div className="flex items-center justify-between border-t border-border px-5 py-3">
            <p className="text-[12px] font-bold text-text3">
              Showing {(current - 1) * PAGE_SIZE + 1}–{Math.min(current * PAGE_SIZE, total)} of {total}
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
      </Card>

      {seatModalOpen && seats && (
        <SeatRequestModal seats={seats} onClose={() => setSeatModalOpen(false)} onSent={(r) => {
          setSeatModalOpen(false);
          loadSeats();
          setNotice(`Request for the ${r.packageName} package (+${r.seats} employees) sent. The admins have been emailed.`);
        }} />
      )}
      {modalOpen && <AddEmployeeModal onClose={() => setModalOpen(false)} onCreated={(email) => { setModalOpen(false); load(); loadSeats(); setNotice(`Invitation email sent to ${email}. They'll set their password from the link.`); }} />}
      {importOpen && <ImportCsvModal onClose={() => setImportOpen(false)} onImported={(result) => { load(); loadSeats(); setNotice(`Imported ${result.created} employee${result.created === 1 ? '' : 's'}${result.skipped ? ` (${result.skipped} skipped — see details)` : ''}.`); }} />}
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
        <Avatar name={summary.employee.fullName} src={summary.employee.avatarUrl} size="sm" tone={tone} />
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
  const [programStartDate, setProgramStartDate] = useState(localDateString());
  const [departments, setDepartments] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    departmentApi.list().then((d) => { setDepartments(d); });
  }, []);

  const submit = async () => {
    if (!fullName.trim()) return setError('Enter the full name.');
    if (!EMAIL_RE.test(email)) return setError('Enter a valid email.');
    if (!department) return setError('Pick a department.');
    setError(null);
    setSaving(true);
    try {
      await employeeApi.create({ fullName, email, department, joinedAt, programStartDate });
      onCreated(email);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not add the employee. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Add employee" subtitle={<>We&apos;ll email them an invitation to set their password. They&apos;ll appear in the roster and analytics.</>} onClose={onClose}>
        <div className="space-y-4 px-6 py-5">
          {error && <div className="rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">{error}</div>}
          <Field label="Full name"><Input placeholder="Jane Smith" value={fullName} onChange={(e) => setFullName(e.target.value)} /></Field>
          <Field label="Email"><Input type="email" placeholder="jane@example.com" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field label="Department">
            <Select value={department} onChange={(e) => setDepartment(e.target.value)}>
              <option value="" disabled>{departments.length === 0 ? 'No departments' : 'Select department'}</option>
              {departments.map((d) => <option key={d} value={d}>{d}</option>)}
            </Select>
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Joined date" hint="When they joined the company">
              <Input type="date" value={joinedAt} onChange={(e) => setJoinedAt(e.target.value)} />
            </Field>
            <Field label="Program start date" hint="Their first series opens on this date">
              <Input type="date" value={programStartDate} onChange={(e) => setProgramStartDate(e.target.value)} />
            </Field>
          </div>
          <div className="flex gap-2.5 pt-1">
            <Button type="button" variant="secondary" className="w-full" onClick={onClose}>Cancel</Button>
            <Button type="button" className="w-full" loading={saving} disabled={saving} onClick={submit}>
              {!saving && <Plus size={15} />} Add and send invite
            </Button>
          </div>
        </div>
    </Modal>
  );
}

const CSV_TEMPLATE = 'fullName,email,department,joinedAt,programStartDate\nJane Smith,jane@example.com,Engineering,2024-01-15,2026-11-02\n';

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
    <Modal title="Import employees from CSV" subtitle={<>Each row sends an invite, same as adding one at a time.</>} onClose={onClose} className="max-w-[520px]">
        <div className="space-y-4 px-6 py-5">
          {error && <div className="rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">{error}</div>}

          {!result && (
            <>
              <p className="text-[12.5px] font-medium text-text2">
                Columns: <code className="rounded bg-cyan-dimmer px-1.5 py-0.5 text-[11.5px]">fullName, email, department, joinedAt, programStartDate</code> (both dates are optional and default to today; the first series opens on programStartDate). Header names like “Name” or “Date joined” work too, and dates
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
    </Modal>
  );
}
