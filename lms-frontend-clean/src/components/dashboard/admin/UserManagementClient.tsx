'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  AlertCircle, ArrowUpDown, Briefcase, Building2, Calendar, CalendarClock, Check, CheckCircle2, ChevronLeft, ChevronRight, Clock, Download,
  Mail, Plus, Power, Search, Send, ShieldCheck, Trash2, Upload, User as UserIcon, UserPlus, Users, X,
} from 'lucide-react';

import {
  Avatar, Badge, Button, Card, Drawer, Field, IconButton, Input, PageHeader, Select, StatCard, Switch,
  Modal, type BadgeTone,
} from '@/components/ui';
import { UserDevicesPanel } from '@/components/dashboard/shared/DeviceSessions';
import { accessRequestApi, ApiError, companyApi, departmentApi, employeeApi, privacyApi, userApi, type BulkImportResult, type UserPage, type UserPageQuery } from '@/lib/services';
import { cn, csvCell, formatDate, localDateString } from '@/lib/utils';
import type { Company, User as LMSUser, UserRole, UserStatus } from '@/types';

const PAGE_SIZE = 25;
/** Rows per request when exporting every matching user (the server's page-size cap). */
const EXPORT_PAGE_SIZE = 100;
const NO_COUNTS: UserPage['counts'] = { ALL: 0, ACTIVE: 0, PENDING: 0, INACTIVE: 0, REQUESTS: 0 };
const NO_ROLES: UserPage['roles'] = { ADMIN: 0, HR: 0, EMPLOYEE: 0 };

const ROLE_LABEL: Record<UserRole, string> = { ADMIN: 'Admin', HR: 'HR', EMPLOYEE: 'Employee' };
const STATUS_LABEL: Record<UserStatus, string> = { ACTIVE: 'Active', INACTIVE: 'Inactive', PENDING: 'Pending' };
const ROLE_TONE: Record<UserRole, BadgeTone> = { ADMIN: 'violet', HR: 'cyan', EMPLOYEE: 'neutral' };
const STATUS_TONE: Record<UserStatus, BadgeTone> = { ACTIVE: 'teal', PENDING: 'amber', INACTIVE: 'neutral' };

type Sort = 'NEWEST' | 'NAME' | 'ACTIVE';
type Tab = 'ALL' | 'ACTIVE' | 'PENDING' | 'INACTIVE' | 'REQUESTS';

const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'At least 2 characters').max(100, 'Too long'),
  email: z.string().email('Enter a valid email'),
  department: z.string().optional(),
  role: z.enum(['HR', 'EMPLOYEE'] as const),
  companyId: z.string().min(1, 'Select a company'),
});
type RegisterFormValues = z.infer<typeof registerSchema>;

function lastSeen(iso?: string): string {
  if (!iso) return 'Never';
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins || 1}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  return days < 30 ? `${days}d ago` : formatDate(iso);
}

function exportCsv(rows: LMSUser[]) {
  const esc = csvCell;
  const head = ['Name', 'Email', 'Company', 'Role', 'Department', 'Status', 'Joined', 'Program start', 'Account created', 'Last login'];
  const lines = rows.map((u) => [
    u.fullName, u.email, u.companyName ?? '', ROLE_LABEL[u.role], u.department ?? '',
    u.awaitingApproval ? 'Awaiting approval' : STATUS_LABEL[u.status],
    u.joinedAt ?? '',
    u.programStartDate ?? '',
    u.createdAt ? localDateString(new Date(u.createdAt)) : '',
    u.lastLogin ? new Date(u.lastLogin).toISOString() : '',
  ].map(esc).join(','));
  const blob = new Blob([[head.map(esc).join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `users-${localDateString()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── Page ────────────────────────────────────────────────────────────────────

export function UserManagementClient({ initialFilter }: { initialFilter?: 'REQUESTS' | 'PENDING' }) {
  const [pageData, setPageData] = useState<UserPage | null>(null);
  const [companyOptions, setCompanyOptions] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  // The search box updates instantly; the server is asked only after typing pauses.
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<Tab>(initialFilter ?? 'ALL');
  const [roleFilter, setRoleFilter] = useState<UserRole | 'ALL'>('ALL');
  const [companyFilter, setCompanyFilter] = useState<string>('ALL');
  const [sort, setSort] = useState<Sort>('NEWEST');
  const [page, setPage] = useState(1);
  // Kept across pages, so a selection can span several pages.
  const [checked, setChecked] = useState<Map<string, LMSUser>>(new Map());
  const [bulkBusy, setBulkBusy] = useState(false);
  const { data: session } = useSession();
  const meId = session?.user?.id;

  const [selected, setSelected] = useState<LMSUser | null>(null);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = { q: query, tab, role: roleFilter, companyId: companyFilter, sort };
  const requestId = useRef(0);
  const loadUsers = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const data = await userApi.page({ q: query, tab, role: roleFilter, companyId: companyFilter, sort, page: page - 1, size: PAGE_SIZE });
      if (id !== requestId.current) return; // a newer request (filters changed meanwhile) wins
      // Past the last page (e.g. its last row was just removed): step back to the last page that has rows.
      const lastPage = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
      if (page > lastPage) { setPage(lastPage); return; }
      setPageData(data);
      setLoadError(null);
      // Keep an open drawer in sync with fresh data.
      setSelected((cur) => (cur ? data.items.find((u) => u.id === cur.id) ?? cur : cur));
    } catch (e) {
      if (id !== requestId.current) return;
      setLoadError(e instanceof Error ? e.message : 'Could not load users');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [query, tab, roleFilter, companyFilter, sort, page]);
  useEffect(() => { loadUsers(); }, [loadUsers]);

  useEffect(() => {
    companyApi.list()
      .then((list) => setCompanyOptions(list.map((c) => ({ id: c.id, name: c.name })).sort((a, b) => a.name.localeCompare(b.name))))
      .catch(() => { /* the company filter just stays empty */ });
  }, []);

  const users = pageData?.items ?? [];
  const counts = pageData?.counts ?? NO_COUNTS;
  const roles = pageData?.roles ?? NO_ROLES;
  const total = pageData?.total ?? 0;

  useEffect(() => { setPage(1); setChecked(new Map()); }, [query, tab, roleFilter, companyFilter, sort]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(page, pages);
  const visible = users;

  /** Every user matching the current filters (all pages), for the CSV export. */
  const exportAll = async () => {
    setExporting(true);
    try {
      const rows: LMSUser[] = [];
      const base: Omit<UserPageQuery, 'page' | 'size'> = filters;
      for (let p = 0; ; p += 1) {
        const data = await userApi.page({ ...base, page: p, size: EXPORT_PAGE_SIZE });
        rows.push(...data.items);
        if (data.items.length < EXPORT_PAGE_SIZE || rows.length >= data.total) break;
      }
      exportCsv(rows);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not export users');
    } finally {
      setExporting(false);
    }
  };

  // Only plain accounts can be bulk-toggled: not admins, not yourself, not access requests / invites.
  const bulkEligible = (u: LMSUser) => u.role !== 'ADMIN' && u.id !== meId && !u.awaitingApproval && u.status !== 'PENDING';
  const eligibleVisible = visible.filter(bulkEligible);
  const chosen = Array.from(checked.values()).filter(bulkEligible);
  const allChecked = eligibleVisible.length > 0 && eligibleVisible.every((u) => checked.has(u.id));
  const toggleOne = (user: LMSUser) => setChecked((cur) => {
    const next = new Map(cur);
    if (next.has(user.id)) next.delete(user.id); else next.set(user.id, user);
    return next;
  });
  const toggleAll = () => setChecked((cur) => {
    const next = new Map(cur);
    if (allChecked) eligibleVisible.forEach((u) => next.delete(u.id));
    else eligibleVisible.forEach((u) => next.set(u.id, u));
    return next;
  });

  const bulkSet = async (status: 'ACTIVE' | 'INACTIVE') => {
    const targets = chosen.filter((u) => u.status !== status);
    if (targets.length === 0) return;
    if (status === 'INACTIVE' && !window.confirm(`Deactivate ${targets.length} user${targets.length === 1 ? '' : 's'}? They won't be able to sign in.`)) return;
    setBulkBusy(true);
    const results = await Promise.allSettled(targets.map((u) => userApi.update(u.id, { status })));
    const failed = results.filter((r) => r.status === 'rejected').length;
    setChecked(new Map());
    setBulkBusy(false);
    await afterChange(`${targets.length - failed} user${targets.length - failed === 1 ? '' : 's'} ${status === 'ACTIVE' ? 'reactivated' : 'deactivated'}${failed ? `, ${failed} failed` : ''}.`);
  };

  const tabs: { key: Tab; label: string; tone?: 'amber' }[] = [
    { key: 'ALL', label: 'All' },
    { key: 'ACTIVE', label: 'Active' },
    { key: 'PENDING', label: 'Invited' },
    { key: 'INACTIVE', label: 'Inactive' },
    { key: 'REQUESTS', label: 'Requests', tone: 'amber' },
  ];

  const afterChange = async (message: string) => {
    setNotice(message);
    await loadUsers();
  };

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="User Management"
        subtitle="Invite people, review access requests and manage every account across companies."
        actions={
          <div className="flex gap-2.5">
            <Button size="lg" variant="secondary" onClick={() => setImportOpen(true)}>
              <Upload size={15} /> Import CSV
            </Button>
            <Button size="lg" onClick={() => setRegisterOpen(true)}>
              <Plus size={15} /> Add user
            </Button>
          </div>
        }
      />

      {notice && (
        <div role="status" className="flex items-center gap-3 rounded-cin-lg border border-teal/30 bg-teal/10 px-4 py-3 text-sm font-semibold text-teal">
          <CheckCircle2 size={16} className="shrink-0" />
          <p className="flex-1">{notice}</p>
          <button onClick={() => setNotice(null)} className="text-teal/70 hover:text-teal" aria-label="Dismiss">✕</button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={Users} tone="cyan" value={counts.ALL} label="Total users"
          hint={`${roles.HR} HR · ${roles.EMPLOYEE} employees`} />
        <StatCard icon={CheckCircle2} tone="teal" value={counts.ACTIVE} label="Active"
          hint={counts.ALL ? `${Math.round((counts.ACTIVE / counts.ALL) * 100)}% of all users` : undefined} />
        <StatCard icon={Send} tone="violet" value={counts.PENDING} label="Invited"
          hint={counts.PENDING ? 'Haven’t set a password yet' : 'No open invitations'} />
        <StatCard icon={UserPlus} tone="amber" value={counts.REQUESTS} label="Awaiting approval"
          hint={counts.REQUESTS ? 'Needs a decision' : 'All caught up'} />
      </div>

      <Card padding="none">
        {/* Toolbar */}
        <div className="space-y-3 border-b border-border px-5 py-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
            {/* A minimum width so, on narrower screens, the filters wrap below instead of squeezing the search. */}
            <div className="flex-1 lg:min-w-[300px] lg:basis-[300px]">
              <Input icon={Search} placeholder="Search name, email, department or company…" value={search}
                onChange={(e) => setSearch(e.target.value)} aria-label="Search users" />
            </div>
            <Select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as UserRole | 'ALL')} className="lg:w-40" aria-label="Filter by role">
              <option value="ALL">All roles</option>
              <option value="ADMIN">Admin</option>
              <option value="HR">HR</option>
              <option value="EMPLOYEE">Employee</option>
            </Select>
            <Select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="lg:w-44" aria-label="Sort users">
              <option value="NEWEST">Sort: Newest</option>
              <option value="NAME">Sort: Name A–Z</option>
              <option value="ACTIVE">Sort: Last active</option>
            </Select>
            <Select value={companyFilter} onChange={(e) => setCompanyFilter(e.target.value)} className="lg:w-52" aria-label="Filter by company">
              <option value="ALL">All companies</option>
              {companyOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <Button variant="secondary" onClick={exportAll} loading={exporting} disabled={total === 0 || exporting} title="Download the filtered list as CSV">
              <Download size={15} /> Export
            </Button>
          </div>

          <div role="tablist" aria-label="Filter by status" className="flex flex-wrap gap-1.5">
            {tabs.map((t) => {
              const active = tab === t.key;
              const count = counts[t.key];
              return (
                <button
                  key={t.key}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t.key)}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[12.5px] font-bold transition-colors',
                    active ? 'border-border2 bg-cyan-dim text-cyan' : 'border-border text-text3 hover:border-border2 hover:text-text2',
                  )}
                >
                  {t.label}
                  <span className={cn(
                    'rounded-full px-1.5 text-[11px] font-extrabold',
                    t.tone === 'amber' && count > 0 ? 'bg-amber text-black' : 'bg-cyan/10 text-text3',
                  )}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {chosen.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 border-b border-border bg-cyan-dim px-5 py-2.5">
            <p className="text-[12.5px] font-extrabold text-cyan">{chosen.length} selected</p>
            <div className="ml-auto flex gap-2">
              <Button size="sm" variant="secondary" loading={bulkBusy} disabled={bulkBusy} onClick={() => bulkSet('ACTIVE')}>Reactivate</Button>
              <Button size="sm" variant="danger" loading={bulkBusy} disabled={bulkBusy} onClick={() => bulkSet('INACTIVE')}><Power size={13} /> Deactivate</Button>
              <Button size="sm" variant="ghost" disabled={bulkBusy} onClick={() => setChecked(new Map())}>Clear</Button>
            </div>
          </div>
        )}

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[940px] border-collapse">
            <thead>
              <tr className="border-b border-border bg-cyan/[0.02]">
                <th className="w-10 py-3 pl-5">
                  <input type="checkbox" aria-label="Select all on this page" checked={allChecked} disabled={eligibleVisible.length === 0}
                    onChange={toggleAll} className="h-4 w-4 cursor-pointer accent-cyan" />
                </th>
                {['User', 'Company', 'Role', 'Department', 'Status', 'Last active', ''].map((h) => (
                  <th key={h || 'actions'} className="px-4 py-3 text-left text-[11px] font-extrabold uppercase tracking-wider text-text3">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="border-b border-border">
                    <td colSpan={8} className="px-5 py-4"><div className="h-9 animate-pulse rounded-cin bg-cyan/[0.06]" /></td>
                  </tr>
                ))
              ) : loadError ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center">
                    <p className="flex items-center justify-center gap-2 text-sm font-semibold text-rose"><AlertCircle size={15} />{loadError}</p>
                    <Button size="sm" variant="secondary" className="mt-3" onClick={() => { setLoading(true); loadUsers(); }}>Retry</Button>
                  </td>
                </tr>
              ) : visible.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-14 text-center text-sm font-semibold text-text3">
                    {counts.ALL === 0 ? 'No users yet. Add one to get started.' : 'No users match these filters.'}
                  </td>
                </tr>
              ) : (
                visible.map((user) => (
                  <tr
                    key={user.id}
                    tabIndex={0}
                    onClick={() => setSelected(user)}
                    onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setSelected(user); } }}
                    className={cn(
                      'cursor-pointer border-b border-border transition-colors last:border-0 hover:bg-cyan-dimmer focus-visible:bg-cyan-dimmer focus-visible:outline-none',
                      checked.has(user.id) && 'bg-cyan-dimmer',
                      user.status === 'INACTIVE' && 'opacity-70',
                    )}
                  >
                    <td className="w-10 py-3.5 pl-5" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" aria-label={`Select ${user.fullName}`} checked={checked.has(user.id)}
                        disabled={!bulkEligible(user)} onChange={() => toggleOne(user)} className="h-4 w-4 cursor-pointer accent-cyan disabled:cursor-not-allowed disabled:opacity-30" />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <Avatar name={user.fullName} src={user.avatarUrl} size="sm" tone={user.awaitingApproval ? 'amber' : 'cyan'} />
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-bold text-text">{user.fullName}</div>
                          <div className="truncate text-[11.5px] font-semibold text-text3">{user.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-[13px] font-semibold text-text2">{user.companyName ?? '—'}</td>
                    <td className="px-5 py-3.5"><Badge tone={ROLE_TONE[user.role]}>{ROLE_LABEL[user.role]}</Badge></td>
                    <td className="px-5 py-3.5 text-[13px] font-semibold text-text2">{user.department ?? '—'}</td>
                    <td className="px-5 py-3.5">
                      {user.awaitingApproval
                        ? <Badge tone="amber" dot>Awaiting approval</Badge>
                        : <Badge tone={STATUS_TONE[user.status]} dot>{STATUS_LABEL[user.status]}</Badge>}
                    </td>
                    <td className="px-5 py-3.5 text-[12.5px] font-semibold text-text3">{lastSeen(user.lastLogin)}</td>
                    <td className="px-5 py-3.5 text-right text-text3"><ChevronRight size={16} className="ml-auto" aria-hidden /></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Footer / pagination */}
        {!loading && !loadError && total > 0 && (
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

      <UserDrawer
        key={selected?.id ?? 'none'}
        user={selected}
        isSelf={!!selected && selected.id === meId}
        onClose={() => setSelected(null)}
        onChanged={afterChange}
      />

      <RegisterUserDrawer
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        onCreated={(email) => { setRegisterOpen(false); afterChange(`Invitation sent to ${email}. They'll set their password from the link.`); }}
      />

      {importOpen && (
        <AdminImportCsvModal
          onClose={() => setImportOpen(false)}
          onImported={(result) => {
            afterChange(`Imported ${result.created} employee${result.created === 1 ? '' : 's'}${result.skipped ? ` (${result.skipped} skipped — see details)` : ''}.`);
          }}
        />
      )}
    </div>
  );
}

// ─── User drawer (details + edit + actions) ─────────────────────────────────

function InfoItem({ icon: Icon, label, hint, children }: {
  icon: typeof Mail;
  label: string;
  /** A short note under the value, e.g. who sets it. */
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-cin border border-border bg-cyan-dimmer px-3.5 py-3">
      <div className="mb-1 flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-wider text-text3">
        <Icon size={12} />{label}
      </div>
      <div className="truncate text-[13px] font-bold text-text">{children}</div>
      {hint && <div className="mt-0.5 truncate text-[11px] font-semibold text-text3">{hint}</div>}
    </div>
  );
}

function UserDrawer({ user, isSelf, onClose, onChanged }: {
  user: LMSUser | null;
  isSelf: boolean;
  onClose: () => void;
  onChanged: (message: string) => Promise<void>;
}) {
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [role, setRole] = useState<UserRole>(user?.role ?? 'EMPLOYEE');
  const [status, setStatus] = useState<UserStatus>(user?.status ?? 'ACTIVE');
  const [department, setDepartment] = useState(user?.department ?? '');
  const [departments, setDepartments] = useState<string[]>([]);
  const [companyId, setCompanyId] = useState(user?.companyId ?? '');
  const [companies, setCompanies] = useState<Company[]>([]);
  const [busy, setBusy] = useState<'save' | 'approve' | 'reject' | 'toggle' | 'invite' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { companyApi.list().then(setCompanies).catch(() => setCompanies([])); }, []);
  useEffect(() => {
    if (!companyId) return;
    departmentApi.list(companyId).then(setDepartments).catch(() => setDepartments([]));
  }, [companyId]);

  const movingCompany = !!user && companyId !== (user.companyId ?? '');
  const deptOptions = useMemo(
    () => Array.from(new Set([...(user?.department && !movingCompany ? [user.department] : []), ...departments])).sort(),
    [departments, user?.department, movingCompany],
  );

  const pickCompany = (id: string) => {
    setCompanyId(id);
    setDepartment(''); // departments belong to a company
  };

  if (!user) return <Drawer open={false} onClose={onClose} title="" children={null} />;

  const isAdmin = user.role === 'ADMIN';
  const request = !!user.awaitingApproval;
  const nameOk = fullName.trim().length >= 2 && fullName.trim().length <= 100;
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const locked = isAdmin || isSelf;
  const changed = movingCompany || fullName.trim() !== user.fullName || email.trim().toLowerCase() !== user.email.toLowerCase() || role !== user.role || status !== user.status || department !== (user.department ?? '');

  const act = async (kind: NonNullable<typeof busy>, task: () => Promise<string>) => {
    setBusy(kind);
    setError(null);
    try {
      const message = await task();
      await onChanged(message);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(null);
    }
  };

  const save = () => act('save', async () => {
    const res = await userApi.update(user.id, {
      ...(fullName.trim() !== user.fullName ? { fullName: fullName.trim() } : {}),
      ...(email.trim().toLowerCase() !== user.email.toLowerCase() ? { email: email.trim() } : {}),
      ...(movingCompany ? { companyId } : {}),
      ...(role !== user.role ? { role } : {}),
      ...(status !== user.status ? { status } : {}),
      ...(department !== (user.department ?? '') ? { department } : {}),
    });
    if (email.trim().toLowerCase() !== user.email.toLowerCase() && user.status === 'PENDING') {
      await userApi.resendInvite(user.id);
      return `${user.fullName} updated. A new invitation was sent to ${email.trim()}.`;
    }
    return status === 'ACTIVE' && res.status === 'PENDING'
      ? `${user.fullName} has no password yet, so a set-password invitation was sent to ${user.email}.`
      : `${user.fullName} updated.`;
  });

  const approve = () => act('approve', async () => {
    await accessRequestApi.approve(user.id);
    return `${user.fullName} approved. A set-password email was sent to ${user.email}.`;
  });

  const reject = () => {
    if (!window.confirm(`Reject ${user.fullName}'s request? Their account will be deactivated.`)) return;
    return act('reject', async () => {
      await accessRequestApi.reject(user.id);
      return `${user.fullName}'s request was rejected.`;
    });
  };

  const resendInvite = () => act('invite', async () => {
    await userApi.resendInvite(user.id);
    return `A new invitation was sent to ${user.email}.`;
  });

  const removeUser = () => act('delete', async () => {
    await userApi.remove(user.id);
    return `${user.fullName} was deleted.`;
  });

  const toggleActive = () => {
    const activate = user.status !== 'ACTIVE';
    return act('toggle', async () => {
      const res = await userApi.update(user.id, { status: activate ? 'ACTIVE' : 'INACTIVE' });
      if (activate && res.status === 'PENDING') return `${user.fullName} has no password yet, so a set-password invitation was sent to ${user.email}.`;
      return `${user.fullName} ${activate ? 'reactivated' : 'deactivated'}.`;
    });
  };

  return (
    <Drawer
      open
      onClose={onClose}
      leading={<Avatar name={user.fullName} src={user.avatarUrl} size="lg" tone={request ? 'amber' : 'cyan'} />}
      title={user.fullName}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <span className="truncate">{user.email}</span>
        </span>
      }
      footer={
        request ? (
          <div className="flex gap-2.5">
            <Button variant="danger" className="w-full" loading={busy === 'reject'} disabled={busy !== null} onClick={reject}>
              <X size={15} /> Reject
            </Button>
            <Button className="w-full" loading={busy === 'approve'} disabled={busy !== null} onClick={approve}>
              <Check size={15} /> Approve
            </Button>
          </div>
        ) : (
          <div className="flex gap-2.5">
            <Button variant="secondary" className="w-full" onClick={onClose}>Close</Button>
            <Button className="w-full" loading={busy === 'save'} disabled={!changed || !nameOk || !emailOk || busy !== null} onClick={save}>
              Save changes
            </Button>
          </div>
        )
      }
    >
      <div className="space-y-6">
        {error && (
          <div role="alert" className="flex gap-2.5 rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">
            <AlertCircle size={15} className="mt-0.5 shrink-0" />{error}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Badge tone={ROLE_TONE[user.role]}>{ROLE_LABEL[user.role]}</Badge>
          {request
            ? <Badge tone="amber" dot>Awaiting approval</Badge>
            : <Badge tone={STATUS_TONE[user.status]} dot>{STATUS_LABEL[user.status]}</Badge>}
        </div>

        {request && (
          <div className="rounded-cin-lg border border-amber/30 bg-amber/[0.07] p-4 text-[13px] font-medium leading-relaxed text-text2">
            <p className="mb-1 font-extrabold text-amber">Access request</p>
            {user.fullName} asked to join <strong className="text-text">{user.companyName ?? 'this company'}</strong> using
            their email address. Approving sends them a link to set their password; rejecting deactivates the request.
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <InfoItem icon={Building2} label="Company">{user.companyName ?? '—'}</InfoItem>
          <InfoItem icon={Briefcase} label="Department">{user.department ?? '—'}</InfoItem>
          {request ? (
            <InfoItem icon={Calendar} label="Requested">{formatDate(user.createdAt)}</InfoItem>
          ) : (
            <InfoItem icon={Calendar} label="Joined" hint="Joined the company">{user.joinedAt ? formatDate(user.joinedAt) : '—'}</InfoItem>
          )}
          {!request && user.role === 'EMPLOYEE' && (
            <InfoItem icon={CalendarClock} label="Program start" hint="Set by HR">
              {user.programStartDate ? formatDate(user.programStartDate) : '—'}
            </InfoItem>
          )}
          {!request && <InfoItem icon={UserPlus} label="Account created">{formatDate(user.createdAt)}</InfoItem>}
          <InfoItem icon={Clock} label="Last active">{lastSeen(user.lastLogin)}</InfoItem>
        </div>

        {!request && (
          <section className="space-y-4">
            <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-text2">Edit account</h3>

            <Field label="Full name" error={!nameOk ? 'Enter 2 to 100 characters' : undefined}>
              <Input value={fullName} maxLength={100} invalid={!nameOk} onChange={(e) => setFullName(e.target.value)} />
            </Field>

            <Field
              label="Email"
              error={!emailOk ? 'Enter a valid email' : undefined}
              hint={user.status === 'PENDING' && email.trim().toLowerCase() !== user.email.toLowerCase() ? 'A new invitation will be sent to this address.' : undefined}
            >
              <Input type="email" icon={Mail} value={email} invalid={!emailOk} disabled={isAdmin} onChange={(e) => setEmail(e.target.value)} />
            </Field>

            <Field label="Role" hint={isAdmin ? 'Admin accounts can’t be changed here.' : isSelf ? 'You can’t change your own role.' : undefined}>
              <Select value={role} onChange={(e) => setRole(e.target.value as UserRole)} disabled={locked}>
                {isAdmin && <option value="ADMIN">Admin</option>}
                <option value="HR">HR Personnel</option>
                <option value="EMPLOYEE">Employee</option>
              </Select>
            </Field>

            <Field
              label="Company"
              hint={movingCompany
                ? 'Moving resets their department and signs them out so they sign in under the new company.'
                : locked ? 'This account’s company can’t be changed here.' : undefined}
            >
              <Select value={companyId} onChange={(e) => pickCompany(e.target.value)} disabled={locked}>
                {companies.filter((c) => c.active !== false || c.id === user.companyId).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
            </Field>

            <Field label="Department">
              <Select value={department} onChange={(e) => setDepartment(e.target.value)}>
                <option value="">— None —</option>
                {deptOptions.map((d) => <option key={d} value={d}>{d}</option>)}
              </Select>
            </Field>

            <Field
              label="Status"
              hint={user.status === 'PENDING' ? 'Becomes Active automatically once they set their password.' : undefined}
            >
              <Select value={status} onChange={(e) => setStatus(e.target.value as UserStatus)} disabled={locked}>
                {user.status === 'PENDING' ? (
                  <>
                    <option value="PENDING">Pending</option>
                    <option value="INACTIVE">Inactive</option>
                  </>
                ) : (
                  <>
                    <option value="ACTIVE">Active</option>
                    <option value="INACTIVE">Inactive</option>
                  </>
                )}
              </Select>
            </Field>
          </section>
        )}

        <EmailDeliverySwitch user={user} />

        {!request && user.status !== 'PENDING' && (
          <section className="space-y-3 rounded-cin-lg border border-border p-4">
            <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-text2">Signed-in devices</h3>
            <UserDevicesPanel userId={user.id} canEditLimit />
          </section>
        )}

        {!request && !locked && user.status !== 'PENDING' && (
          <section className="rounded-cin-lg border border-border p-4">
            <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-text2">
              {user.status === 'ACTIVE' ? 'Deactivate account' : 'Reactivate account'}
            </h3>
            <p className="mt-1 text-[12.5px] font-medium leading-relaxed text-text3">
              {user.status === 'ACTIVE'
                ? 'They will no longer be able to sign in. Their progress is kept.'
                : 'Lets them sign in again. If they never set a password, a new invitation is emailed.'}
            </p>
            <Button
              size="sm"
              variant={user.status === 'ACTIVE' ? 'danger' : 'secondary'}
              className="mt-3"
              loading={busy === 'toggle'}
              disabled={busy !== null}
              onClick={toggleActive}
            >
              <Power size={14} /> {user.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
            </Button>
          </section>
        )}

        {!request && !locked && user.status === 'PENDING' && (
          <section className="rounded-cin-lg border border-border p-4">
            <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-text2">Invitation</h3>
            <p className="mt-1 text-[12.5px] font-medium leading-relaxed text-text3">
              {user.email} hasn’t set a password yet. Send a fresh link (valid for 7 days) if the first one expired or got lost.
            </p>
            <Button size="sm" variant="secondary" className="mt-3" loading={busy === 'invite'} disabled={busy !== null} onClick={resendInvite}>
              <Send size={14} /> Resend invitation
            </Button>
          </section>
        )}

        <section className="rounded-cin-lg border border-border p-4">
          <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-text2">Personal data</h3>
          <p className="mt-1 text-[12.5px] font-medium leading-relaxed text-text3">
            Everything kept about {user.fullName}, as a JSON file: for a data request, or to keep before deleting the account.
          </p>
          <a
            href={privacyApi.userDataUrl(user.id)}
            download
            className="mt-3 inline-flex h-9 items-center gap-2 rounded-cin-lg border border-border2 bg-cyan-dimmer px-4 font-display text-[13px] font-bold text-text transition-colors hover:border-cyan/40 hover:text-cyan"
          >
            <Download size={14} /> Download their data
          </a>
        </section>

        {!locked && (
          <section className="rounded-cin-lg border border-rose/30 bg-rose/[0.05] p-4">
            <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-rose">Delete account</h3>
            <p className="mt-1 text-[12.5px] font-medium leading-relaxed text-text3">
              Permanently removes {user.fullName} with their progress, quiz attempts, feedback and sign-in history, and removes
              their name and email from the activity log and sent emails. It’s gone from nightly backups after 14 days. This can’t be undone
              {user.status === 'ACTIVE' ? ' — deactivating is usually the safer choice.' : '.'}
            </p>
            {confirmDelete ? (
              <div className="mt-3 flex items-center gap-2">
                <Button size="sm" variant="danger" loading={busy === 'delete'} disabled={busy !== null} onClick={removeUser}>
                  <Trash2 size={14} /> Yes, delete permanently
                </Button>
                <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => setConfirmDelete(false)}>Cancel</Button>
              </div>
            ) : (
              <Button size="sm" variant="danger" className="mt-3" disabled={busy !== null} onClick={() => setConfirmDelete(true)}>
                <Trash2 size={14} /> Delete user
              </Button>
            )}
          </section>
        )}
      </div>
    </Drawer>
  );
}

// ─── Add-user drawer ─────────────────────────────────────────────────────────

function RegisterUserDrawer({ open, onClose, onCreated }: {
  open: boolean;
  onClose: () => void;
  onCreated: (email: string) => void;
}) {
  const { register, handleSubmit, watch, reset, formState: { errors } } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { role: 'HR', companyId: '' },
  });
  const selectedRole = watch('role');
  const selectedCompany = watch('companyId');
  const [companies, setCompanies] = useState<Company[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (open) companyApi.list().then(setCompanies).catch(() => setCompanies([])); }, [open]);
  useEffect(() => {
    if (!selectedCompany) { setDepartments([]); return; }
    departmentApi.list(selectedCompany).then(setDepartments).catch(() => setDepartments([]));
  }, [selectedCompany]);
  useEffect(() => { if (!open) { reset({ role: 'HR', companyId: '' }); setError(null); } }, [open, reset]);

  const submit = async (data: RegisterFormValues) => {
    setSubmitting(true);
    setError(null);
    try {
      await userApi.create({
        fullName: data.fullName, email: data.email, role: data.role,
        department: data.department, companyId: data.companyId,
      });
      onCreated(data.email);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not create the user. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Add a user"
      subtitle="They'll receive an email to set their password."
      leading={<span className="flex h-11 w-11 items-center justify-center rounded-cin-lg bg-cyan/10 text-cyan"><UserPlus size={20} /></span>}
      footer={
        <div className="flex gap-2.5">
          <Button type="button" variant="secondary" className="w-full" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="register-user-form" className="w-full" loading={submitting} disabled={submitting}>
            {!submitting && <ShieldCheck size={15} />} Send invitation
          </Button>
        </div>
      }
    >
      <form id="register-user-form" onSubmit={handleSubmit(submit)} className="space-y-5" noValidate>
        {error && (
          <div role="alert" className="flex gap-2.5 rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">
            <AlertCircle size={15} className="mt-0.5 shrink-0" />{error}
          </div>
        )}

        <fieldset>
          <legend className="mb-2 block text-[12px] font-bold uppercase tracking-wider text-text2">Role</legend>
          <div className="grid grid-cols-2 gap-2.5">
            {(['HR', 'EMPLOYEE'] as const).map((r) => (
              <label
                key={r}
                className={cn(
                  'flex cursor-pointer items-center gap-2.5 rounded-cin border px-4 py-3 text-[13px] font-bold transition-all',
                  selectedRole === r ? 'border-border2 bg-cyan-dim text-cyan shadow-glow' : 'border-border text-text2 hover:border-border2',
                )}
              >
                <input type="radio" value={r} {...register('role')} className="sr-only" />
                {r === 'HR' ? <Briefcase size={15} /> : <UserIcon size={15} />}
                {r === 'HR' ? 'HR Personnel' : 'Employee'}
              </label>
            ))}
          </div>
        </fieldset>

        <Field label="Full name" error={errors.fullName?.message}>
          <Input type="text" placeholder="John Doe" maxLength={100} invalid={!!errors.fullName} {...register('fullName')} />
        </Field>

        <Field label="Email" error={errors.email?.message}>
          <Input icon={Mail} type="email" placeholder="john.doe@example.com" invalid={!!errors.email} {...register('email')} />
        </Field>

        <Field label="Company" error={errors.companyId?.message}>
          <Select {...register('companyId')} invalid={!!errors.companyId}>
            <option value="">— Select company —</option>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>

        <Field label="Department (optional)">
          <Select {...register('department')} disabled={!selectedCompany}>
            <option value="">{selectedCompany ? '— Select department —' : 'Pick a company first'}</option>
            {departments.map((d) => <option key={d} value={d}>{d}</option>)}
          </Select>
        </Field>

        <div className="rounded-cin border border-border bg-cyan-dimmer px-4 py-3 text-[12.5px] font-medium leading-relaxed text-text2">
          <strong className="text-amber">Note:</strong> the invitation link lets them choose a password and is valid for 7 days.
        </div>
      </form>
    </Drawer>
  );
}

const CSV_TEMPLATE = 'fullName,email,department,joinedAt\nJane Smith,jane@example.com,Engineering,2026-01-15\n';

function downloadCsvTemplate() {
  const blob = new Blob([CSV_TEMPLATE], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'employee-import-template.csv';
  a.click();
  URL.revokeObjectURL(url);
}

function AdminImportCsvModal({ onClose, onImported }: { onClose: () => void; onImported: (result: BulkImportResult) => void }) {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyId, setCompanyId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<BulkImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  useEffect(() => { companyApi.list().then(setCompanies).catch(() => setCompanies([])); }, []);

  const submit = async () => {
    if (!companyId) return setError('Select which company these employees belong to.');
    if (!file) return setError('Choose a CSV file first.');
    setError(null);
    setImporting(true);
    try {
      const res = await employeeApi.bulkImport(file, companyId);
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
    <Modal title="Import employees from CSV" subtitle={<>Creates Employee accounts (not HR/Admin) in the selected company.</>} onClose={onClose} className="max-w-[520px]">
        <div className="space-y-4 px-6 py-5">
          {error && <div className="rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">{error}</div>}

          {!result && (
            <>
              <Field label="Company">
                <Select value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
                  <option value="">— Select company —</option>
                  {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
              <p className="text-[12.5px] font-medium text-text2">
                Columns: <code className="rounded bg-cyan-dimmer px-1.5 py-0.5 text-[11.5px]">fullName, email, department, joinedAt</code> (joinedAt is optional — defaults to today). Everyone’s program starts today; their HR can move it. Header names like “Name” or “Date joined” work too, and dates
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
                <Button type="button" className="w-full" loading={importing} disabled={importing || !file || !companyId} onClick={submit}>
                  {!importing && <Upload size={15} />} Import
                </Button>
              </>
            )}
          </div>
        </div>
    </Modal>
  );
}

/** "Send emails to this person": off for demo / test accounts, saved right away. */
function EmailDeliverySwitch({ user }: { user: LMSUser }) {
  const [enabled, setEnabled] = useState(user.emailEnabled !== false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = async (next: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await userApi.update(user.id, { emailEnabled: next });
      setEnabled(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-cin-lg border border-border p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-text2">Send emails to this person</h3>
          <p className="mt-1 text-[12px] font-medium text-text3">
            {enabled
              ? 'Invites, password resets, reminders and broadcasts are emailed to this address.'
              : 'Nothing is emailed to this address (use this for demo and test accounts). Emails are still listed as “not sent” in the Email log.'}
          </p>
          {error && <p role="alert" className="mt-1 text-[12px] font-semibold text-rose">{error}</p>}
        </div>
        <Switch checked={enabled} loading={busy} onChange={toggle} aria-label="Send emails to this person" />
      </div>
    </section>
  );
}
