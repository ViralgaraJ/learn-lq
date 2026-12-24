'use client';

import { Fragment, useEffect, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle, AlertTriangle, Briefcase, Building2, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Clock, Layers, Plus,
  Search, Trash2, UserCheck, UserX, Users,
} from 'lucide-react';

import {
  Avatar, Badge, Button, Card, Drawer, Field, IconButton, Input, PageHeader, ProgressBar, Select, StatCard, Switch,
  type BadgeTone,
} from '@/components/ui';
import { DepartmentCatalogPanel } from '@/components/dashboard/admin/DepartmentCatalogPanel';
import {
  ApiError, departmentAdminApi, departmentCatalogApi, type CatalogEntry, type DepartmentDetail,
} from '@/lib/services';
import { cn, formatDate } from '@/lib/utils';

export interface PersonRow {
  id: string;
  companyId: string;
  fullName: string;
  email: string;
  role: 'ADMIN' | 'HR' | 'EMPLOYEE';
  status: 'ACTIVE' | 'INACTIVE' | 'PENDING';
  department?: string | null;
  lastLogin?: string | null;
}

export interface CompanyOption { id: string; name: string }
export interface DeptStats { avg: number; atRisk: number }

type Tab = 'ALL' | 'STAFFED' | 'EMPTY';

interface Group {
  key: string;
  catalogId: string | null;
  name: string;
  rows: DepartmentDetail[];
  members: number;
  employees: number;
  atRisk: number;
  avg: number | null;
}

const PAGE_SIZE = 10;
const ROLE_TONE: Record<PersonRow['role'], BadgeTone> = { ADMIN: 'violet', HR: 'cyan', EMPLOYEE: 'teal' };
const STATUS_TONE: Record<PersonRow['status'], BadgeTone> = { ACTIVE: 'teal', PENDING: 'amber', INACTIVE: 'neutral' };

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const nameError = (name: string) =>
  name.trim().length < 2 || name.trim().length > 60 ? 'Enter a name between 2 and 60 characters.' : undefined;

function lastSeen(iso?: string | null): string {
  if (!iso) return 'Never signed in';
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins || 1}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  return days < 30 ? `${days}d ago` : formatDate(iso);
}

function Alert({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="flex gap-2.5 rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">
      <AlertCircle size={15} className="mt-0.5 shrink-0" />{children}
    </div>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

/**
 * Why the "Add department" form can't be saved yet, or null. It always needs a company: a
 * department with none appears only in the Catalogue (A2). The Catalogue's own "New standard
 * department" button is the way to make one without a company.
 */
export function addDepartmentProblem(
  name: string,
  existing: { name: string; active: boolean } | null,
  companiesToAdd: number,
): string | null {
  if (existing && !existing.active) return `${existing.name} is archived. Restore it on the Catalogue tab first.`;
  if (companiesToAdd === 0) {
    return existing
      ? `Pick at least one company to add ${existing.name} to.`
      : `Pick at least one company for ${name}. To add it to the catalogue only, use “New standard department” on the Catalogue tab.`;
  }
  return null;
}

export function DepartmentsClient({ departments, people, companies, stats }: {
  departments: DepartmentDetail[];
  people: PersonRow[];
  companies: CompanyOption[];
  stats: Record<string, DeptStats>;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();

  const [search, setSearch] = useState('');
  const [company, setCompany] = useState('ALL');
  const [tab, setTab] = useState<Tab>('ALL');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [catalogCreateOpen, setCatalogCreateOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // Departments = one row per department with its companies; Catalogue = defaults, codes, archive.
  const [view, setView] = useState<'DEPARTMENTS' | 'CATALOGUE'>('DEPARTMENTS');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [addName, setAddName] = useState('');
  const [catalog, setCatalog] = useState<CatalogEntry[] | null>(null);
  const [catalogKey, setCatalogKey] = useState(0);

  useEffect(() => {
    departmentCatalogApi.list().then(setCatalog).catch(() => setCatalog([]));
  }, [catalogKey, departments]);

  const openAdd = (name = '') => { setAddName(name); setCreateOpen(true); };

  const selected = departments.find((d) => d.id === selectedId) ?? null;

  const refresh = (message: string) => {
    setNotice(message);
    setCatalogKey((k) => k + 1);
    startTransition(() => router.refresh());
  };

  const companyOptions = useMemo(() => {
    const map = new Map<string, string>();
    departments.forEach((d) => map.set(d.companyId, d.companyName));
    companies.forEach((c) => map.set(c.id, c.name));
    return Array.from(map, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [departments, companies]);

  // One group per department (its catalogue entry), holding each company's copy.
  const groups = useMemo(() => {
    const map = new Map<string, Group>();
    for (const d of departments) {
      if (company !== 'ALL' && d.companyId !== company) continue;
      const key = d.catalogId ?? `name:${d.name.toLowerCase()}`;
      const g = map.get(key) ?? {
        key, catalogId: d.catalogId ?? null, name: d.standardName ?? d.name, rows: [], members: 0, employees: 0,
        atRisk: 0, avg: null,
      };
      g.rows.push(d);
      g.members += d.members;
      g.employees += d.employees;
      g.atRisk += stats[`${d.companyId}::${d.name}`]?.atRisk ?? 0;
      map.set(key, g);
    }
    for (const g of Array.from(map.values())) {
      g.rows.sort((x, y) => x.companyName.localeCompare(y.companyName));
      // Progress weighted by each company's number of employees in it.
      const weighted = g.rows.filter((d) => d.employees > 0 && stats[`${d.companyId}::${d.name}`]);
      const n = weighted.reduce((t, d) => t + d.employees, 0);
      g.avg = n ? Math.round(weighted.reduce((t, d) => t + stats[`${d.companyId}::${d.name}`].avg * d.employees, 0) / n) : null;
    }
    return Array.from(map.values()).sort((x, y) => x.name.localeCompare(y.name));
  }, [departments, stats, company]);

  const counts = useMemo(() => ({
    ALL: groups.length,
    STAFFED: groups.filter((g) => g.members > 0).length,
    EMPTY: groups.filter((g) => g.members === 0).length,
  }), [groups]);

  const assignedEmployees = departments.reduce((n, d) => n + d.employees, 0);
  const unassigned = people.filter((p) => p.role === 'EMPLOYEE' && !p.department).length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return groups.filter((g) =>
      (tab === 'ALL' || (tab === 'STAFFED') === g.members > 0)
      && (!q || g.name.toLowerCase().includes(q)
        || g.rows.some((d) => d.name.toLowerCase().includes(q) || d.companyName.toLowerCase().includes(q))));
  }, [groups, search, tab]);

  useEffect(() => { setPage(1); }, [search, company, tab]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const visible = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  const tabs: { key: Tab; label: string }[] = [
    { key: 'ALL', label: 'All' }, { key: 'STAFFED', label: 'With members' }, { key: 'EMPTY', label: 'Empty' },
  ];

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="Departments"
        subtitle={view === 'CATALOGUE'
          ? 'Default departments for new companies, codes and archiving.'
          : 'Each department exists once and is shared by the companies that use it.'}
        actions={view === 'CATALOGUE'
          ? <Button size="lg" onClick={() => setCatalogCreateOpen(true)}><Plus size={15} /> New standard department</Button>
          : <Button size="lg" onClick={() => openAdd()}><Plus size={15} /> Add department</Button>}
      />

      <div role="tablist" aria-label="Department view" className="inline-flex gap-1 rounded-cin-lg border border-border bg-cyan-dimmer p-1">
        {([['DEPARTMENTS', 'Departments'], ['CATALOGUE', 'Catalogue']] as const).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={view === key}
            onClick={() => setView(key)}
            className={cn(
              'rounded-cin px-4 py-1.5 text-[13px] font-bold transition-colors',
              view === key ? 'bg-cyan-dim text-cyan shadow-glow' : 'text-text3 hover:text-text',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {notice && (
        <div role="status" className="flex items-center gap-3 rounded-cin-lg border border-teal/30 bg-teal/10 px-4 py-3 text-sm font-semibold text-teal">
          <CheckCircle2 size={16} className="shrink-0" />
          <p className="flex-1">{notice}</p>
          <button onClick={() => setNotice(null)} className="text-teal/70 hover:text-teal" aria-label="Dismiss">✕</button>
        </div>
      )}

      {view === 'CATALOGUE' ? (
        <DepartmentCatalogPanel
          companies={companies}
          createOpen={catalogCreateOpen}
          onCreateClose={() => setCatalogCreateOpen(false)}
          onChanged={refresh}
        />
      ) : (<>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={Layers} tone="cyan" value={groups.length} label="Departments"
          hint={`used by ${plural(new Set(departments.map((d) => d.companyId)).size, 'company').replace('companys', 'companies')}`} />
        <StatCard icon={Users} tone="violet" value={assignedEmployees} label="Employees assigned" hint="In a department" />
        <StatCard icon={UserX} tone={unassigned ? 'amber' : 'teal'} value={unassigned} label="Unassigned employees"
          hint={unassigned ? 'Assign from User Management' : 'Everyone has a department'} />
        <StatCard icon={Briefcase} tone={counts.EMPTY ? 'amber' : 'teal'} value={counts.EMPTY} label="Empty departments"
          hint={counts.EMPTY ? 'No members in any company' : 'All in use'} />
      </div>

      {/* Toolbar */}
      <Card padding="md">
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
          <div className="flex-1">
            <Input icon={Search} placeholder="Search departments or companies…" value={search}
              onChange={(e) => setSearch(e.target.value)} aria-label="Search departments" />
          </div>
          <Select value={company} onChange={(e) => setCompany(e.target.value)} className="lg:w-56" aria-label="Filter by company">
            <option value="ALL">All companies</option>
            {companyOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <div role="tablist" aria-label="Filter" className="flex gap-1.5">
            {tabs.map((t) => (
              <button
                key={t.key}
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => setTab(t.key)}
                className={cn(
                  'inline-flex items-center gap-2 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[12.5px] font-bold transition-colors',
                  tab === t.key ? 'border-border2 bg-cyan-dim text-cyan' : 'border-border text-text3 hover:border-border2 hover:text-text2',
                )}
              >
                {t.label}
                <span className="rounded-full bg-cyan/10 px-1.5 text-[11px] font-extrabold text-text3">{counts[t.key]}</span>
              </button>
            ))}
          </div>
        </div>
      </Card>

      {/* One row per department; its companies underneath */}
      <Card padding="none" className="overflow-hidden">
        {departments.length === 0 ? (
          <div className="px-5 py-14 text-center">
            <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-cin border border-border bg-cyan-dimmer text-text3"><Layers size={22} /></span>
            <p className="font-display text-[15px] font-extrabold text-text">No departments yet</p>
            <p className="mt-1 text-[12.5px] font-medium text-text3">Create departments so employees can be grouped and analysed by team.</p>
            <Button className="mt-4" onClick={() => openAdd()}><Plus size={15} /> Add department</Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse">
              <thead>
                <tr className="border-b border-border bg-cyan/[0.02]">
                  {[['Department', ''], ['Companies', ''], ['Employees', 'text-right'], ['Progress', ''], ['At risk', 'text-right'], ['', '']].map(([h, align], i) => (
                    <th key={i} className={cn('px-5 py-3 text-left text-[11px] font-extrabold uppercase tracking-wider text-text3', align)}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 ? (
                  <tr><td colSpan={6} className="px-5 py-12 text-center text-sm font-semibold text-text3">No departments match these filters.</td></tr>
                ) : visible.map((g) => {
                  const open = expanded === g.key;
                  return (
                    <Fragment key={g.key}>
                      <tr
                        tabIndex={0}
                        aria-expanded={open}
                        onClick={() => setExpanded(open ? null : g.key)}
                        onKeyDown={(e) => { if (e.key === 'Enter') setExpanded(open ? null : g.key); }}
                        className={cn(
                          'cursor-pointer border-b border-border transition-colors hover:bg-cyan-dimmer focus-visible:bg-cyan-dimmer focus-visible:outline-none',
                          open && 'bg-cyan-dimmer',
                        )}
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-cin bg-cyan/10 text-cyan"><Layers size={16} /></span>
                            <div className="min-w-0">
                              <span className="truncate text-[13.5px] font-bold text-text">{g.name}</span>
                              <div className="text-[11.5px] font-semibold text-text3">
                                {g.members === 0 ? 'No members' : plural(g.members, 'member')}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex max-w-[320px] flex-wrap gap-1.5">
                            {g.rows.slice(0, 3).map((d) => (
                              <span key={d.id} className="rounded-full border border-border px-2 py-0.5 text-[11.5px] font-bold text-text2">{d.companyName}</span>
                            ))}
                            {g.rows.length > 3 && <span className="px-1 text-[11.5px] font-bold text-text3">+{g.rows.length - 3} more</span>}
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-right text-[13px] font-bold tabular-nums text-text">{g.employees}</td>
                        <td className="px-5 py-3.5">
                          {g.avg === null ? (
                            <span className="text-[12px] font-semibold text-text3">—</span>
                          ) : (
                            <div className="flex w-36 items-center gap-2.5">
                              <ProgressBar value={g.avg} className="flex-1" />
                              <span className="w-9 text-right text-[12px] font-bold tabular-nums text-text2">{g.avg}%</span>
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          {g.atRisk > 0
                            ? <Badge tone="rose">{g.atRisk}</Badge>
                            : <span className="text-[12px] font-semibold text-text3">{g.employees > 0 ? '0' : '—'}</span>}
                        </td>
                        <td className="px-5 py-3.5 text-right text-text3">
                          <ChevronDown size={16} className={cn('ml-auto transition-transform', open && 'rotate-180')} />
                        </td>
                      </tr>
                      {open && (
                        <tr className="border-b border-border bg-cyan/[0.015]">
                          <td colSpan={6} className="px-5 pb-4 pt-1">
                            <ul className="divide-y divide-border overflow-hidden rounded-cin border border-border">
                              {g.rows.map((d) => {
                                const st = stats[`${d.companyId}::${d.name}`];
                                return (
                                  <li key={d.id}>
                                    <button type="button" onClick={() => setSelectedId(d.id)}
                                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-cyan-dimmer">
                                      <Building2 size={14} className="shrink-0 text-text3" />
                                      <div className="min-w-0 flex-1">
                                        <div className="truncate text-[13px] font-bold text-text">{d.companyName}</div>
                                        <div className="text-[11.5px] font-semibold text-text3">
                                          {d.members === 0 ? 'No members' : plural(d.members, 'member')}
                                          {d.name !== g.name && ` · called “${d.name}” here`}
                                        </div>
                                      </div>
                                      {st && d.employees > 0 && (
                                        <div className="hidden w-32 items-center gap-2 sm:flex">
                                          <ProgressBar value={st.avg} className="flex-1" />
                                          <span className="w-9 text-right text-[11.5px] font-bold tabular-nums text-text2">{st.avg}%</span>
                                        </div>
                                      )}
                                      {st && st.atRisk > 0 && <Badge tone="rose">{st.atRisk} at risk</Badge>}
                                      <ChevronRight size={15} className="text-text3" />
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                              <p className="text-[11.5px] font-medium text-text3">
                                One {g.name} department, shared by {plural(g.rows.length, 'company').replace('companys', 'companies')}.
                                Select a company to see its people, rename it there or remove it.
                              </p>
                              {g.catalogId && (
                                <Button size="sm" variant="secondary" onClick={() => openAdd(g.name)}>
                                  <Plus size={13} /> Add companies
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {filtered.length > 0 && (
          <div className="flex items-center justify-between border-t border-border px-5 py-3">
            <p className="text-[12px] font-bold text-text3">
              Showing {(current - 1) * PAGE_SIZE + 1}–{Math.min(current * PAGE_SIZE, filtered.length)} of {filtered.length}
            </p>
            {pages > 1 && (
              <div className="flex items-center gap-1.5">
                <IconButton aria-label="Previous page" className="h-8 w-8" disabled={current === 1} onClick={() => setPage(current - 1)}><ChevronLeft size={15} /></IconButton>
                <span className="px-2 text-[12px] font-bold text-text2">{current} / {pages}</span>
                <IconButton aria-label="Next page" className="h-8 w-8" disabled={current === pages} onClick={() => setPage(current + 1)}><ChevronRight size={15} /></IconButton>
              </div>
            )}
          </div>
        )}
      </Card>
      </>)}

      <DepartmentDrawer
        key={selected?.id ?? 'none'}
        department={selected}
        siblings={departments}
        people={people}
        stats={selected ? stats[`${selected.companyId}::${selected.name}`] : undefined}
        onClose={() => setSelectedId(null)}
        onChanged={refresh}
      />

      <AddDepartmentDrawer
        open={createOpen}
        catalog={catalog}
        companies={companyOptions.filter((c) => companies.some((x) => x.id === c.id))}
        initialName={addName}
        initialCompany={company !== 'ALL' ? company : ''}
        onClose={() => setCreateOpen(false)}
        onDone={(msg) => { setCreateOpen(false); refresh(msg); }}
      />
    </div>
  );
}

// ─── Add ─────────────────────────────────────────────────────────────────────

/**
 * Add a department, never a duplicate: typing a name that already exists switches
 * to "add companies to it"; only a new name creates a department (once, shared by
 * every company that later picks it).
 */
function AddDepartmentDrawer({ open, catalog, companies, initialName, initialCompany, onClose, onDone }: {
  open: boolean;
  catalog: CatalogEntry[] | null;
  companies: CompanyOption[];
  initialName: string;
  initialCompany: string;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [name, setName] = useState(initialName);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [nameErr, setNameErr] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(initialName);
    setPicked(new Set(initialCompany ? [initialCompany] : []));
    setNameErr(undefined);
    setError(null);
  }, [open, initialName, initialCompany]);

  const trimmed = name.trim().replace(/\s+/g, ' ');
  const existing = trimmed.length >= 2
    ? (catalog ?? []).find((e) => e.name.toLowerCase() === trimmed.toLowerCase()) ?? null
    : null;
  const has = new Set((existing?.companies ?? []).map((c) => c.companyId));
  const toAdd = Array.from(picked).filter((id) => !has.has(id));
  const suggestions = (catalog ?? []).filter((e) => e.active);

  const toggle = (id: string) => setPicked((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const submit = async () => {
    const invalid = nameError(trimmed);
    setNameErr(invalid);
    if (invalid) return;
    const problem = addDepartmentProblem(trimmed, existing, toAdd.length);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const entry = existing ?? await departmentCatalogApi.create({ name: trimmed });
      if (toAdd.length) await departmentCatalogApi.addToCompanies(entry.id, toAdd);
      onDone(existing
        ? `${entry.name} was added to ${plural(toAdd.length, 'company').replace('companys', 'companies')}.`
        : `${entry.name} was created${toAdd.length ? ` for ${plural(toAdd.length, 'company').replace('companys', 'companies')}` : ''}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Add a department"
      subtitle="Each department exists once and is shared by the companies that use it."
      leading={<span className="flex h-11 w-11 items-center justify-center rounded-cin-lg bg-cyan/10 text-cyan"><Layers size={20} /></span>}
      footer={
        <div className="flex gap-2.5">
          <Button variant="secondary" className="w-full" onClick={onClose}>Cancel</Button>
          <Button className="w-full" loading={saving} disabled={saving || catalog === null} onClick={submit}>
            {existing ? `Add to ${toAdd.length ? plural(toAdd.length, 'company').replace('companys', 'companies') : 'companies'}` : 'Create department'}
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {error && <Alert>{error}</Alert>}
        <Field label="Department" error={nameErr} hint="Pick an existing department or type a new name.">
          <Input value={name} maxLength={60} placeholder="e.g. Engineering" invalid={!!nameErr} list="department-names"
            autoFocus onChange={(e) => { setName(e.target.value); setError(null); }} />
          <datalist id="department-names">
            {suggestions.map((e) => <option key={e.id} value={e.name} />)}
          </datalist>
        </Field>

        {existing ? (
          <div className="flex gap-2.5 rounded-cin border border-cyan/30 bg-cyan/[0.06] px-4 py-3 text-[12.5px] font-semibold text-cyan">
            <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
            <span>
              <strong>{existing.name}</strong> already exists
              {existing.companies.length ? ` (used by ${plural(existing.companies.length, 'company').replace('companys', 'companies')})` : ''}.
              Pick the companies to add it to. No new department is created.
            </span>
          </div>
        ) : trimmed.length >= 2 && (
          <div className="flex gap-2.5 rounded-cin border border-border bg-cyan-dimmer px-4 py-3 text-[12.5px] font-semibold text-text2">
            <Plus size={15} className="mt-0.5 shrink-0" />
            <span><strong>{trimmed}</strong> is new. It’s created once and shared; pick at least one company below. More can be added later.</span>
          </div>
        )}

        <section>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-text2">Companies <span className="normal-case tracking-normal text-text3">(at least one)</span></h3>
            {companies.length > 0 && (
              <button type="button" className="text-[12px] font-extrabold text-cyan hover:underline"
                onClick={() => setPicked(toAdd.length ? new Set() : new Set(companies.map((c) => c.id).filter((id) => !has.has(id))))}>
                {toAdd.length ? 'Clear all' : 'Select all'}
              </button>
            )}
          </div>
          <ul className="divide-y divide-border overflow-hidden rounded-cin border border-border">
            {companies.map((c) => {
              const already = has.has(c.id);
              return (
                <li key={c.id} className="flex items-center gap-3 px-3.5 py-2.5">
                  <Building2 size={14} className="shrink-0 text-text3" />
                  <span className={cn('min-w-0 flex-1 truncate text-[13px] font-bold', already ? 'text-text3' : 'text-text')}>{c.name}</span>
                  {already
                    ? <Badge tone="teal">Already has it</Badge>
                    : <Switch checked={picked.has(c.id)} onChange={() => toggle(c.id)} aria-label={`Add to ${c.name}`} />}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </Drawer>
  );
}

// ─── Details / rename / delete ───────────────────────────────────────────────

function Tile({ label, children, tone }: { label: string; children: React.ReactNode; tone?: 'rose' }) {
  return (
    <div className="rounded-cin border border-border bg-cyan-dimmer px-3.5 py-3">
      <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-text3">{label}</div>
      <div className={cn('mt-1 font-display text-[20px] font-extrabold leading-none', tone === 'rose' ? 'text-rose' : 'text-text')}>{children}</div>
    </div>
  );
}

const UNASSIGN = '__unassign__';
const MEMBER_PREVIEW = 8;

function DepartmentDrawer({ department, siblings, people, stats, onClose, onChanged }: {
  department: DepartmentDetail | null;
  siblings: DepartmentDetail[];
  people: PersonRow[];
  stats?: DeptStats;
  onClose: () => void;
  onChanged: (message: string) => void;
}) {
  const [name, setName] = useState(department?.name ?? '');
  const [nameErr, setNameErr] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [moveTo, setMoveTo] = useState('');

  if (!department) return <Drawer open={false} onClose={onClose} title="" children={null} />;

  const members = people
    .filter((p) => p.companyId === department.companyId && p.department === department.name)
    .sort((a, b) => a.fullName.localeCompare(b.fullName));
  const others = siblings.filter((d) => d.companyId === department.companyId && d.id !== department.id);
  const changed = name.trim() !== department.name;

  const run = async (kind: NonNullable<typeof busy>, task: () => Promise<string>) => {
    setBusy(kind);
    setError(null);
    try {
      const message = await task();
      onClose();
      onChanged(message);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(null);
    }
  };

  const save = () => {
    const err = nameError(name);
    setNameErr(err);
    if (err) return;
    return run('save', async () => {
      await departmentAdminApi.rename(department.id, name.trim());
      return `Renamed to ${name.trim()}.`;
    });
  };

  const remove = () => run('delete', async () => {
    await departmentAdminApi.remove(department.id,
      department.members > 0 ? (moveTo === UNASSIGN ? { unassign: true } : { moveTo }) : {});
    const removed = `${department.name} was removed from ${department.companyName}.`;
    if (department.members === 0) return removed;
    const target = others.find((d) => d.id === moveTo)?.name;
    return moveTo === UNASSIGN
      ? `${removed} ${plural(department.members, 'member')} left unassigned.`
      : `${removed} ${plural(department.members, 'member')} moved to ${target}.`;
  });

  return (
    <Drawer
      open
      onClose={onClose}
      leading={<span className="flex h-11 w-11 items-center justify-center rounded-cin-lg bg-cyan/10 text-cyan"><Layers size={20} /></span>}
      title={department.name}
      subtitle={<span className="flex items-center gap-1.5"><Building2 size={12} />{department.companyName}</span>}
      footer={
        <div className="flex gap-2.5">
          <Button variant="secondary" className="w-full" onClick={onClose}>Close</Button>
          <Button className="w-full" loading={busy === 'save'} disabled={!changed || busy !== null} onClick={save}>Save changes</Button>
        </div>
      }
    >
      <div className="space-y-7">
        {error && <Alert>{error}</Alert>}

        <section>
          <h3 className="mb-3 text-[12px] font-extrabold uppercase tracking-wider text-text2">Overview</h3>
          <div className="grid grid-cols-2 gap-3">
            <Tile label="Employees">{department.employees}</Tile>
            <Tile label="Other members">{department.members - department.employees}</Tile>
            <Tile label="Avg progress">{department.employees && stats ? `${stats.avg}%` : '—'}</Tile>
            <Tile label="At risk" tone={stats && stats.atRisk ? 'rose' : undefined}>{stats?.atRisk ?? 0}</Tile>
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-[12px] font-semibold text-text3">
            <Clock size={12} /> Created {formatDate(department.createdAt)}
          </p>
        </section>

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-text2">Members</h3>
            <Link href="/dashboard/admin/users" className="text-[12px] font-extrabold text-cyan hover:underline">Manage users</Link>
          </div>
          {members.length === 0 ? (
            <div className="rounded-cin border border-dashed border-border px-4 py-5 text-center text-[12.5px] font-semibold text-text3">
              Nobody is in this department yet. Assign people from User Management.
            </div>
          ) : (
            <ul className="overflow-hidden rounded-cin border border-border">
              {members.slice(0, MEMBER_PREVIEW).map((p, i, arr) => (
                <li key={p.id} className={cn('flex items-center gap-3 px-3.5 py-3', i < arr.length - 1 && 'border-b border-border')}>
                  <Avatar name={p.fullName} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-bold text-text">{p.fullName}</div>
                    <div className="truncate text-[11.5px] font-semibold text-text3">{p.email} · {lastSeen(p.lastLogin)}</div>
                  </div>
                  <Badge tone={ROLE_TONE[p.role]}>{p.role === 'EMPLOYEE' ? 'Employee' : p.role}</Badge>
                  <Badge tone={STATUS_TONE[p.status]}>{p.status.toLowerCase()}</Badge>
                </li>
              ))}
              {members.length > MEMBER_PREVIEW && (
                <li className="border-t border-border bg-cyan-dimmer px-3.5 py-2.5 text-center text-[12px] font-bold text-text3">
                  and {members.length - MEMBER_PREVIEW} more
                </li>
              )}
            </ul>
          )}
        </section>

        <section>
          <h3 className="mb-3 text-[12px] font-extrabold uppercase tracking-wider text-text2">Rename</h3>
          <Field label="Department name" error={nameErr} hint="Members keep their assignment when a department is renamed.">
            <Input value={name} maxLength={60} invalid={!!nameErr}
              onChange={(e) => { setName(e.target.value); setNameErr(undefined); }}
              onKeyDown={(e) => { if (e.key === 'Enter' && changed) save(); }} />
          </Field>
        </section>

        <section className="rounded-cin-lg border border-rose/30 bg-rose/[0.04] p-4">
          <h3 className="flex items-center gap-1.5 text-[12px] font-extrabold uppercase tracking-wider text-rose">
            <AlertTriangle size={13} /> Remove from {department.companyName}
          </h3>
          {!confirmDelete ? (
            <>
              <p className="mt-1 text-[12.5px] font-medium leading-relaxed text-text3">
                {department.members > 0
                  ? `${plural(department.members, 'person')} ${department.members === 1 ? 'is' : 'are'} in this department. You'll choose where they go before it is removed from ${department.companyName}.`
                  : `This department is empty. It will be removed from ${department.companyName}; a standard department stays in the Catalogue tab, where it can be deleted for good.`}
              </p>
              <Button size="sm" variant="danger" className="mt-3" disabled={busy !== null} onClick={() => setConfirmDelete(true)}>
                <Trash2 size={14} /> Remove from company
              </Button>
            </>
          ) : (
            <div className="mt-2 space-y-3">
              {department.members > 0 && (
                <Field label={`Move ${plural(department.members, 'member')} to`}>
                  <Select value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
                    <option value="">— Choose —</option>
                    {others.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    <option value={UNASSIGN}>Leave unassigned</option>
                  </Select>
                </Field>
              )}
              <p className="text-[12.5px] font-medium text-text2">
                Remove <strong className="text-text">{department.name}</strong> from {department.companyName}?
              </p>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => { setConfirmDelete(false); setMoveTo(''); }}>Cancel</Button>
                <Button size="sm" variant="danger" loading={busy === 'delete'}
                  disabled={busy !== null || (department.members > 0 && !moveTo)} onClick={remove}>
                  <Trash2 size={14} /> Remove
                </Button>
              </div>
            </div>
          )}
        </section>
      </div>
    </Drawer>
  );
}
