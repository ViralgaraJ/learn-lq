'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle, AlertTriangle, BookOpen, Building2, CheckCircle2, ChevronRight, Clock, Globe,
  Image as ImageIcon, Layers, Plus, Power, Search, Trash2, Download, UserCheck, Users,
} from 'lucide-react';

import {
  Avatar, Badge, Button, Card, CompanyLogo, Drawer, Field, Input, PageHeader, ProgressBar, Select, StatCard, Switch,
  type BadgeTone,
} from '@/components/ui';
import { CompanyDepartments } from '@/components/dashboard/admin/CompanyDepartments';
import { CompanySessionPolicyEditor } from '@/components/dashboard/admin/SessionPolicySettings';
import {
  ApiError, companyApi, confirmsName, courseApi, privacyApi, departmentCatalogApi, type CatalogEntry, type CourseAdminRow, type CourseAssignmentRow,
} from '@/lib/services';
import { cn, formatDate } from '@/lib/utils';

export interface CompanyRow {
  id: string;
  name: string;
  domain: string | null;
  logoUrl: string | null;
  active: boolean;
  createdAt: string;
  users: number;
  hr: number;
  employees: number;
  awaiting: number;
  avgProgress: number;
  atRisk: number;
  overdueSections: number;
}

export interface PersonRow {
  id: string;
  companyId: string;
  fullName: string;
  email: string;
  role: 'ADMIN' | 'HR' | 'EMPLOYEE';
  status: 'ACTIVE' | 'INACTIVE' | 'PENDING';
  awaitingApproval?: boolean;
  lastLogin?: string | null;
  /** Profile photo path, or null for initials. */
  avatarUrl?: string | null;
}

type Tab = 'ALL' | 'ACTIVE' | 'INACTIVE';
type Sort = 'NAME' | 'NEWEST' | 'EMPLOYEES';

const DOMAIN_RE = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/;
const STATUS_TONE: Record<PersonRow['status'], BadgeTone> = { ACTIVE: 'teal', PENDING: 'amber', INACTIVE: 'neutral' };

/** Same clean-up the backend applies, so the form can show errors before a round trip. */
function normalizeDomain(raw: string): string {
  let d = raw.trim().toLowerCase().replace(/^https?:\/\//, '');
  const at = d.lastIndexOf('@');
  if (at >= 0) d = d.slice(at + 1);
  return d.replace(/[/?#].*$/, '');
}

function validate(name: string, domain: string, logo: string): Record<string, string> {
  const errors: Record<string, string> = {};
  if (name.trim().length < 2 || name.trim().length > 100) errors.name = 'Enter a name between 2 and 100 characters.';
  const d = normalizeDomain(domain);
  if (d && !DOMAIN_RE.test(d)) errors.domain = 'Enter a valid domain such as acme.com.';
  if (logo.trim() && !/^https?:\/\/\S+$/i.test(logo.trim())) errors.logo = 'Logo must be an http(s) URL.';
  return errors;
}

function lastSeen(iso?: string | null): string {
  if (!iso) return 'Never signed in';
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins || 1}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  return days < 30 ? `${days}d ago` : formatDate(iso);
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/**
 * What "Total users" is made of: every account in these companies, admins included (A4),
 * e.g. "1 HR · 2 employees · 1 admin".
 */
export function userBreakdown(companies: readonly { users: number; hr: number; employees: number }[]): string {
  const hr = companies.reduce((n, c) => n + c.hr, 0);
  const employees = companies.reduce((n, c) => n + c.employees, 0);
  const admins = companies.reduce((n, c) => n + Math.max(0, c.users - c.hr - c.employees), 0);
  return [`${hr} HR`, plural(employees, 'employee'), ...(admins > 0 ? [plural(admins, 'admin')] : [])].join(' · ');
}

// ─── Logo tile ───────────────────────────────────────────────────────────────

const Logo = CompanyLogo;

// ─── Page ────────────────────────────────────────────────────────────────────

export function CompaniesClient({ companies, people, initialTab }: {
  companies: CompanyRow[];
  people: PersonRow[];
  initialTab?: 'ACTIVE' | 'INACTIVE';
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();

  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<Tab>(initialTab ?? 'ALL');
  const [sort, setSort] = useState<Sort>('NAME');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const selected = companies.find((c) => c.id === selectedId) ?? null;

  const refresh = (message: string) => {
    setNotice(message);
    startTransition(() => router.refresh());
  };

  const counts = useMemo(() => ({
    ALL: companies.length,
    ACTIVE: companies.filter((c) => c.active).length,
    INACTIVE: companies.filter((c) => !c.active).length,
  }), [companies]);

  const totalUsers = companies.reduce((n, c) => n + c.users, 0);
  const totalEmployees = companies.reduce((n, c) => n + c.employees, 0);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return companies
      .filter((c) => (tab === 'ALL' || (tab === 'ACTIVE') === c.active)
        && (!q || c.name.toLowerCase().includes(q) || (c.domain ?? '').toLowerCase().includes(q)))
      .sort((a, b) => sort === 'NAME' ? a.name.localeCompare(b.name)
        : sort === 'NEWEST' ? new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          : b.employees - a.employees || a.name.localeCompare(b.name));
  }, [companies, search, tab, sort]);

  const tabs: { key: Tab; label: string }[] = [
    { key: 'ALL', label: 'All' }, { key: 'ACTIVE', label: 'Active' }, { key: 'INACTIVE', label: 'Inactive' },
  ];

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="Companies"
        subtitle="Each company is an isolated tenant with its own HR, employees and progress. The series catalog is shared."
        actions={<Button size="lg" onClick={() => setCreateOpen(true)}><Plus size={15} /> Add company</Button>}
      />

      {notice && (
        <div role="status" className="flex items-center gap-3 rounded-cin-lg border border-teal/30 bg-teal/10 px-4 py-3 text-sm font-semibold text-teal">
          <CheckCircle2 size={16} className="shrink-0" />
          <p className="flex-1">{notice}</p>
          <button onClick={() => setNotice(null)} className="text-teal/70 hover:text-teal" aria-label="Dismiss">✕</button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={Building2} tone="cyan" value={counts.ALL} label="Companies" hint={`${counts.ACTIVE} active`} />
        <StatCard icon={Power} tone={counts.INACTIVE ? 'amber' : 'teal'} value={counts.INACTIVE} label="Inactive"
          hint={counts.INACTIVE ? 'Users can’t sign in' : 'All companies active'} />
        <StatCard icon={Users} tone="violet" value={totalUsers} label="Total users" hint={userBreakdown(companies)} />
        <StatCard icon={UserCheck} tone="teal" value={totalEmployees} label="Employees" hint="Across all companies" />
      </div>

      {/* Toolbar */}
      <Card padding="md">
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
          <div className="flex-1">
            <Input icon={Search} placeholder="Search by company name or domain…" value={search}
              onChange={(e) => setSearch(e.target.value)} aria-label="Search companies" />
          </div>
          <div role="tablist" aria-label="Filter by status" className="flex gap-1.5">
            {tabs.map((t) => (
              <button
                key={t.key}
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => setTab(t.key)}
                className={cn(
                  'inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[12.5px] font-bold transition-colors',
                  tab === t.key ? 'border-border2 bg-cyan-dim text-cyan' : 'border-border text-text3 hover:border-border2 hover:text-text2',
                )}
              >
                {t.label}
                <span className="rounded-full bg-cyan/10 px-1.5 text-[11px] font-extrabold text-text3">{counts[t.key]}</span>
              </button>
            ))}
          </div>
          <Select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="lg:w-48" aria-label="Sort companies">
            <option value="NAME">Sort: Name</option>
            <option value="NEWEST">Sort: Newest</option>
            <option value="EMPLOYEES">Sort: Most employees</option>
          </Select>
        </div>
      </Card>

      {/* Table */}
      <Card padding="none" className="overflow-hidden">
        {companies.length === 0 ? (
          <div className="px-5 py-14 text-center">
            <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-cin border border-border bg-cyan-dimmer text-text3"><Building2 size={22} /></span>
            <p className="font-display text-[15px] font-extrabold text-text">No companies yet</p>
            <p className="mt-1 text-[12.5px] font-medium text-text3">Add your first company to start onboarding HR and employees.</p>
            <Button className="mt-4" onClick={() => setCreateOpen(true)}><Plus size={15} /> Add company</Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse">
              <thead>
                <tr className="border-b border-border bg-cyan/[0.02]">
                  {[
                    ['Company', ''], ['Status', ''], ['HR', 'text-right'], ['Employees', 'text-right'],
                    ['Progress', ''], ['At risk', 'text-right'], ['Created', ''], ['', ''],
                  ].map(([h, align], i) => (
                    <th key={i} className={cn('px-5 py-3 text-left text-[11px] font-extrabold uppercase tracking-wider text-text3', align)}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 ? (
                  <tr><td colSpan={8} className="px-5 py-12 text-center text-sm font-semibold text-text3">No companies match these filters.</td></tr>
                ) : visible.map((c) => (
                  <tr
                    key={c.id}
                    tabIndex={0}
                    onClick={() => setSelectedId(c.id)}
                    onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setSelectedId(c.id); } }}
                    className={cn(
                      'cursor-pointer border-b border-border transition-colors last:border-0 hover:bg-cyan-dimmer',
                      'focus-visible:bg-cyan-dimmer focus-visible:outline-none',
                      !c.active && 'opacity-70',
                    )}
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <Logo name={c.name} url={c.logoUrl} size={36} />
                        <div className="min-w-0">
                          <div className="truncate text-[13.5px] font-bold text-text">{c.name}</div>
                          <div className="truncate text-[11.5px] font-semibold text-text3">{c.domain ?? 'No domain set'}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge tone={c.active ? 'teal' : 'neutral'} dot>{c.active ? 'Active' : 'Inactive'}</Badge>
                    </td>
                    <td className="px-5 py-3.5 text-right text-[13px] font-bold tabular-nums">
                      {c.hr === 0 ? <span className="text-amber">None</span> : <span className="text-text">{c.hr}</span>}
                    </td>
                    <td className="px-5 py-3.5 text-right text-[13px] font-bold tabular-nums text-text">
                      {c.employees}
                      {c.awaiting > 0 && <span className="ml-2 rounded-full bg-amber px-1.5 py-0.5 text-[10px] font-extrabold text-black" title="Access requests waiting">+{c.awaiting}</span>}
                    </td>
                    <td className="px-5 py-3.5">
                      {c.employees === 0 ? (
                        <span className="text-[12px] font-semibold text-text3">—</span>
                      ) : (
                        <div className="flex w-36 items-center gap-2.5">
                          <ProgressBar value={c.avgProgress} className="flex-1" />
                          <span className="w-9 text-right text-[12px] font-bold tabular-nums text-text2">{c.avgProgress}%</span>
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {c.atRisk > 0 ? <Badge tone="rose">{c.atRisk}</Badge> : <span className="text-[12px] font-semibold text-text3">{c.employees > 0 ? '0' : '—'}</span>}
                    </td>
                    <td className="px-5 py-3.5 text-[12.5px] font-semibold text-text3">{formatDate(c.createdAt)}</td>
                    <td className="px-5 py-3.5 text-right text-text3"><ChevronRight size={16} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {companies.length > 0 && (
          <div className="border-t border-border px-5 py-3 text-[12px] font-bold text-text3">
            Showing {visible.length} of {companies.length} {companies.length === 1 ? 'company' : 'companies'}
          </div>
        )}
      </Card>

      <CompanyDrawer
        key={selected?.id ?? 'none'}
        company={selected}
        people={people}
        onClose={() => setSelectedId(null)}
        onChanged={refresh}
      />

      <CreateCompanyDrawer
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(name) => { setCreateOpen(false); refresh(`${name} was created. Add its HR from User Management.`); }}
      />
    </div>
  );
}

// ─── Shared form fields ──────────────────────────────────────────────────────

function CompanyFields({ name, domain, logo, setName, setDomain, setLogo, errors }: {
  name: string; domain: string; logo: string;
  setName: (v: string) => void; setDomain: (v: string) => void; setLogo: (v: string) => void;
  errors: Record<string, string>;
}) {
  return (
    <div className="space-y-4">
      <Field label="Company name" error={errors.name}>
        <Input value={name} maxLength={100} placeholder="Acme Corporation" invalid={!!errors.name}
          onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field
        label="Email domain (optional)"
        error={errors.domain}
        hint="People who register with this email domain are matched to the company. Must be unique. Leave empty to add people by hand only."
      >
        <Input icon={Globe} value={domain} placeholder="acme.com" invalid={!!errors.domain}
          onChange={(e) => setDomain(e.target.value)} />
      </Field>
      <Field label="Logo URL (optional)" error={errors.logo}>
        <div className="flex items-center gap-3">
          <div className="flex-1">
            <Input icon={ImageIcon} value={logo} placeholder="https://…/logo.png" invalid={!!errors.logo}
              onChange={(e) => setLogo(e.target.value)} />
          </div>
          {logo.trim() && !errors.logo && <Logo key={logo} name={name || '?'} url={logo.trim()} size={40} />}
        </div>
      </Field>
    </div>
  );
}

function Alert({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="flex gap-2.5 rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">
      <AlertCircle size={15} className="mt-0.5 shrink-0" />{children}
    </div>
  );
}

// ─── Create ──────────────────────────────────────────────────────────────────

function CreateCompanyDrawer({ open, onClose, onCreated }: {
  open: boolean; onClose: () => void; onCreated: (name: string) => void;
}) {
  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [logo, setLogo] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Departments created together with the company: standard ones (defaults
  // pre-ticked) plus any company-only names. Optional; can be done later too.
  const [catalog, setCatalog] = useState<CatalogEntry[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [custom, setCustom] = useState<string[]>([]);
  const [customInput, setCustomInput] = useState('');
  // Course access granted in the same step (published courses on by default).
  const [courses, setCourses] = useState<CourseAdminRow[] | null>(null);
  const [pickedCourses, setPickedCourses] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open || courses) return;
    courseApi.adminOverview()
      .then((all) => {
        const sorted = [...all].sort((x, y) => x.phase - y.phase || x.title.localeCompare(y.title));
        setCourses(sorted);
        setPickedCourses(new Set(sorted.filter((c) => c.published).map((c) => c.slug)));
      })
      .catch(() => setCourses([]));
  }, [open, courses]);

  useEffect(() => {
    if (!open || catalog) return;
    departmentCatalogApi.list()
      .then((all) => {
        const active = all.filter((e) => e.active);
        setCatalog(active);
        setPicked(new Set(active.filter((e) => e.isDefault).map((e) => e.id)));
      })
      .catch(() => setCatalog([]));
  }, [open, catalog]);

  const toggleIn = (set: React.Dispatch<React.SetStateAction<Set<string>>>, key: string) => set((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const addCustom = () => {
    const n = customInput.trim().replace(/\s+/g, ' ');
    if (n.length < 2 || n.length > 60) return;
    // An existing department is switched on rather than created a second time.
    const known = (catalog ?? []).find((e) => e.name.toLowerCase() === n.toLowerCase());
    if (known) setPicked((prev) => new Set(prev).add(known.id));
    else if (!custom.some((c) => c.toLowerCase() === n.toLowerCase())) setCustom([...custom, n]);
    setCustomInput('');
  };

  const reset = () => {
    setName(''); setDomain(''); setLogo(''); setErrors({}); setError(null);
    setCustom([]); setCustomInput('');
    setPicked(new Set((catalog ?? []).filter((e) => e.isDefault).map((e) => e.id)));
    setPickedCourses(new Set((courses ?? []).filter((c) => c.published).map((c) => c.slug)));
  };
  const close = () => { reset(); onClose(); };

  const submit = async () => {
    const v = validate(name, domain, logo);
    setErrors(v);
    if (Object.keys(v).length) return;
    setSaving(true);
    setError(null);
    try {
      await companyApi.create({
        name: name.trim(),
        domain: normalizeDomain(domain) || undefined,
        logoUrl: logo.trim() || undefined,
        catalogIds: Array.from(picked),
        customDepartments: custom,
        courseSlugs: Array.from(pickedCourses),
      });
      const created = name.trim();
      reset();
      onCreated(created);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not create the company. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={close}
      title="Add a company"
      subtitle="Create a new tenant with its series access and departments. You can add HR and employees next."
      leading={<span className="flex h-11 w-11 items-center justify-center rounded-cin-lg bg-cyan/10 text-cyan"><Building2 size={20} /></span>}
      footer={
        <div className="flex gap-2.5">
          <Button variant="secondary" className="w-full" onClick={close}>Cancel</Button>
          <Button className="w-full" loading={saving} disabled={saving} onClick={submit}>Create company</Button>
        </div>
      }
    >
      <div className="space-y-5">
        {error && <Alert>{error}</Alert>}
        <CompanyFields name={name} domain={domain} logo={logo} setName={setName} setDomain={setDomain} setLogo={setLogo} errors={errors} />

        <section>
          <div className="mb-1 flex items-center justify-between">
            <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-text2">Series access</h3>
            {courses && courses.length > 0 && (
              <button type="button" className="text-[12px] font-extrabold text-cyan hover:underline"
                onClick={() => setPickedCourses(pickedCourses.size ? new Set() : new Set(courses.map((c) => c.slug)))}>
                {pickedCourses.size ? 'Clear all' : 'Select all'}
              </button>
            )}
          </div>
          <p className="mb-3 text-[11.5px] font-medium text-text3">
            Published series are on. You can change series access any time from the company’s page.
          </p>
          {courses === null ? (
            <p className="rounded-cin border border-dashed border-border px-4 py-5 text-center text-[12.5px] font-semibold text-text3">Loading…</p>
          ) : courses.length === 0 ? (
            <p className="rounded-cin border border-dashed border-border px-4 py-5 text-center text-[12.5px] font-semibold text-text3">
              No series in the catalog yet.
            </p>
          ) : (
            <ul className="overflow-hidden rounded-cin border border-border divide-y divide-border">
              {courses.map((c) => (
                <li key={c.slug} className="flex items-center gap-3 px-3.5 py-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-cin bg-teal/10 text-teal"><BookOpen size={14} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-bold text-text">{c.title}</span>
                      {!c.published && <Badge tone="neutral">Draft</Badge>}
                    </div>
                    <div className="text-[11.5px] font-semibold text-text3">Phase {c.phase}</div>
                  </div>
                  <Switch checked={pickedCourses.has(c.slug)} onChange={() => toggleIn(setPickedCourses, c.slug)}
                    aria-label={`Give the new company ${c.title}`} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <div className="mb-1 flex items-center justify-between">
            <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-text2">Departments</h3>
            {catalog && catalog.length > 0 && (
              <button type="button" className="text-[12px] font-extrabold text-cyan hover:underline"
                onClick={() => setPicked(picked.size ? new Set() : new Set(catalog.map((e) => e.id)))}>
                {picked.size ? 'Clear all' : 'Select all'}
              </button>
            )}
          </div>
          <p className="mb-3 text-[11.5px] font-medium text-text3">
            The usual ones are on. You can add, rename or remove departments any time later.
          </p>
          {catalog === null ? (
            <p className="rounded-cin border border-dashed border-border px-4 py-5 text-center text-[12.5px] font-semibold text-text3">Loading…</p>
          ) : (
            <ul className="overflow-hidden rounded-cin border border-border divide-y divide-border">
              {catalog.map((e) => (
                <li key={e.id} className="flex items-center gap-3 px-3.5 py-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-cin bg-violet/10 text-violet"><Layers size={14} /></span>
                  <div className="min-w-0 flex-1">
                    <span className="truncate text-[13px] font-bold text-text">{e.name}</span>
                    {e.code && <div className="text-[11.5px] font-semibold text-text3">{e.code}</div>}
                  </div>
                  <Switch checked={picked.has(e.id)} onChange={() => toggleIn(setPicked, e.id)}
                    aria-label={`Create ${e.name} for the new company`} />
                </li>
              ))}
              {custom.map((c) => (
                <li key={c} className="flex items-center gap-3 px-3.5 py-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-cin bg-violet/10 text-violet"><Layers size={14} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-bold text-text">{c}</span>
                      <Badge tone="neutral">New</Badge>
                    </div>
                  </div>
                  <button type="button" aria-label={`Remove ${c}`} onClick={() => setCustom(custom.filter((x) => x !== c))}
                    className="rounded p-1 text-text3 transition-colors hover:text-rose">
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 flex gap-2">
            <Input value={customInput} maxLength={60} placeholder="A new department (not in the list above)"
              aria-label="Company-only department"
              onChange={(e) => setCustomInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }} />
            <Button size="sm" variant="secondary" disabled={customInput.trim().length < 2} onClick={addCustom}>
              <Plus size={13} /> Add
            </Button>
          </div>
        </section>
      </div>
    </Drawer>
  );
}

// ─── Details / edit / status / delete ────────────────────────────────────────

function Tile({ label, children, tone }: { label: string; children: React.ReactNode; tone?: 'rose' }) {
  return (
    <div className="rounded-cin border border-border bg-cyan-dimmer px-3.5 py-3">
      <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-text3">{label}</div>
      <div className={cn('mt-1 font-display text-[20px] font-extrabold leading-none', tone === 'rose' ? 'text-rose' : 'text-text')}>{children}</div>
    </div>
  );
}

function CompanyDrawer({ company, people, onClose, onChanged }: {
  company: CompanyRow | null;
  people: PersonRow[];
  onClose: () => void;
  onChanged: (message: string) => void;
}) {
  const [name, setName] = useState(company?.name ?? '');
  const [domain, setDomain] = useState(company?.domain ?? '');
  const [logo, setLogo] = useState(company?.logoUrl ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'status' | 'delete' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [typed, setTyped] = useState('');

  const [courses, setCourses] = useState<CourseAssignmentRow[] | null>(null);
  const [coursesError, setCoursesError] = useState<string | null>(null);
  const [togglingSlug, setTogglingSlug] = useState<string | null>(null);
  const [savedSlug, setSavedSlug] = useState<string | null>(null);

  useEffect(() => {
    if (!company) return;
    let active = true;
    companyApi.listCourses(company.id)
      .then((rows) => { if (active) setCourses(rows); })
      .catch(() => { if (active) setCoursesError('Could not load the series catalog.'); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company?.id]);

  if (!company) return <Drawer open={false} onClose={onClose} title="" children={null} />;

  const toggleCourse = async (row: CourseAssignmentRow, next: boolean) => {
    if (!next && row.employeesInProgress > 0) {
      const ok = window.confirm(
        `${plural(row.employeesInProgress, 'employee')} at ${company.name} already started "${row.title}". ` +
        'Removing access hides it from them too. Continue?',
      );
      if (!ok) return;
    }
    setTogglingSlug(row.slug);
    setCoursesError(null);
    setCourses((prev) => prev?.map((r) => (r.slug === row.slug ? { ...r, assigned: next } : r)) ?? prev);
    try {
      if (next) await companyApi.assignCourse(company.id, row.slug);
      else await companyApi.unassignCourse(company.id, row.slug);
      // This toggle already saved on its own — flash a quick confirmation so it's
      // never ambiguous with the separate "Save changes" button below, which only
      // covers the company-details fields.
      setSavedSlug(row.slug);
      setTimeout(() => setSavedSlug((s) => (s === row.slug ? null : s)), 1500);
    } catch (e) {
      setCourses((prev) => prev?.map((r) => (r.slug === row.slug ? { ...r, assigned: !next } : r)) ?? prev);
      setCoursesError(e instanceof ApiError || e instanceof Error ? e.message : 'Could not update series access.');
    } finally {
      setTogglingSlug(null);
    }
  };

  const hrPeople = people.filter((p) => p.companyId === company.id && p.role === 'HR');
  const changed = name.trim() !== company.name
    || normalizeDomain(domain) !== (company.domain ?? '')
    || logo.trim() !== (company.logoUrl ?? '');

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
    const v = validate(name, domain, logo);
    setErrors(v);
    if (Object.keys(v).length) return;
    return run('save', async () => {
      await companyApi.update(company.id, {
        name: name.trim(),
        domain: normalizeDomain(domain),   // '' clears it
        logoUrl: logo.trim(),
      });
      return `${name.trim()} updated.`;
    });
  };

  const toggleActive = () => run('status', async () => {
    await companyApi.update(company.id, { active: !company.active });
    return company.active
      ? `${company.name} deactivated. Its users can no longer sign in.`
      : `${company.name} reactivated.`;
  });

  const remove = () => run('delete', async () => {
    const done = await privacyApi.eraseCompany(company.id, typed);
    const who = done.peopleDeleted > 0 ? ` and ${(done.peopleDeleted === 1 ? '1 person' : `${done.peopleDeleted} people`)}` : '';
    return `${done.companyName}${who} ${who ? 'were' : 'was'} erased for good. Backups no longer hold it after ${formatDate(done.goneFromBackupsBy)}.`;
  });

  return (
    <Drawer
      open
      onClose={onClose}
      leading={<Logo name={company.name} url={company.logoUrl} />}
      title={company.name}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <span>{company.domain ?? 'No domain set'}</span>
          <Badge tone={company.active ? 'teal' : 'neutral'} dot>{company.active ? 'Active' : 'Inactive'}</Badge>
        </span>
      }
      footer={
        <div className="flex gap-2.5">
          <Button variant="secondary" className="w-full" onClick={onClose}>Close</Button>
          <Button className="w-full" loading={busy === 'save'} disabled={!changed || busy !== null} onClick={save}>Save changes</Button>
        </div>
      }
    >
      <div className="space-y-7">
        {error && <Alert>{error}</Alert>}

        {/* Overview */}
        <section>
          <h3 className="mb-3 text-[12px] font-extrabold uppercase tracking-wider text-text2">Overview</h3>
          <div className="grid grid-cols-2 gap-3">
            <Tile label="Users">{company.users}</Tile>
            <Tile label="Employees">{company.employees}</Tile>
            <Tile label="Avg progress">{company.employees ? `${company.avgProgress}%` : '—'}</Tile>
            <Tile label="At risk" tone={company.atRisk ? 'rose' : undefined}>{company.atRisk}</Tile>
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-[12px] font-semibold text-text3">
            <Clock size={12} /> Created {formatDate(company.createdAt)}
            {company.overdueSections > 0 && <span className="text-rose">· {plural(company.overdueSections, 'overdue lesson')}</span>}
          </p>
        </section>

        {/* HR contacts */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-text2">HR contacts</h3>
            <Link href="/dashboard/admin/users" className="text-[12px] font-extrabold text-cyan hover:underline">Manage users</Link>
          </div>
          {hrPeople.length === 0 ? (
            <div className="rounded-cin border border-dashed border-border px-4 py-5 text-center text-[12.5px] font-semibold text-text3">
              No HR user yet. Add one from User Management so this company can manage its employees.
            </div>
          ) : (
            <ul className="overflow-hidden rounded-cin border border-border">
              {hrPeople.map((p, i) => (
                <li key={p.id} className={cn('flex items-center gap-3 px-3.5 py-3', i < hrPeople.length - 1 && 'border-b border-border')}>
                  <Avatar name={p.fullName} src={p.avatarUrl} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-bold text-text">{p.fullName}</div>
                    <div className="truncate text-[11.5px] font-semibold text-text3">{p.email} · {lastSeen(p.lastLogin)}</div>
                  </div>
                  <Badge tone={STATUS_TONE[p.status]}>{p.status.toLowerCase()}</Badge>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Departments */}
        <section>
          <h3 className="mb-1 text-[12px] font-extrabold uppercase tracking-wider text-text2">Departments</h3>
          <p className="mb-3 text-[11.5px] font-medium text-text3">
            Employees and HR of {company.name} can be assigned to these.
          </p>
          <CompanyDepartments companyId={company.id} companyName={company.name} />
        </section>

        {/* Course access */}
        <section>
          <div className="mb-1 flex items-center justify-between">
            <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-text2">Series access</h3>
            <Link href="/dashboard/admin/series" className="text-[12px] font-extrabold text-cyan hover:underline">Manage series</Link>
          </div>
          <p className="mb-3 text-[11.5px] font-medium text-text3">
            Each toggle saves right away — it has nothing to do with “Save changes” below, which is only for the company details.
          </p>
          {coursesError && <Alert>{coursesError}</Alert>}
          {courses === null ? (
            <p className="rounded-cin border border-dashed border-border px-4 py-5 text-center text-[12.5px] font-semibold text-text3">Loading…</p>
          ) : courses.length === 0 ? (
            <p className="rounded-cin border border-dashed border-border px-4 py-5 text-center text-[12.5px] font-semibold text-text3">
              No series in the catalog yet.
            </p>
          ) : (
            <ul className="overflow-hidden rounded-cin border border-border divide-y divide-border">
              {courses.map((c) => (
                <li key={c.slug} className="flex items-center gap-3 px-3.5 py-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-cin bg-teal/10 text-teal"><BookOpen size={14} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-bold text-text">{c.title}</span>
                      {!c.published && <Badge tone="neutral">Draft</Badge>}
                    </div>
                    <div className="truncate text-[11.5px] font-semibold text-text3">
                      Phase {c.phase}{c.employeesInProgress > 0 ? ` · ${plural(c.employeesInProgress, 'employee')} in progress` : ''}
                    </div>
                  </div>
                  {savedSlug === c.slug && (
                    <span className="flex items-center gap-1 text-[11px] font-extrabold text-teal animate-fade-slide">
                      <CheckCircle2 size={12} /> Saved
                    </span>
                  )}
                  <Switch
                    checked={c.assigned}
                    loading={togglingSlug === c.slug}
                    onChange={(next) => toggleCourse(c, next)}
                    aria-label={`Grant ${c.title} to ${company.name}`}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Edit */}
        <section>
          <h3 className="mb-3 text-[12px] font-extrabold uppercase tracking-wider text-text2">Company details</h3>
          <CompanyFields name={name} domain={domain} logo={logo} setName={setName} setDomain={setDomain} setLogo={setLogo} errors={errors} />
        </section>

        {/* Device policy overrides */}
        <section>
          <h3 className="mb-1 text-[12px] font-extrabold uppercase tracking-wider text-text2">Login &amp; devices</h3>
          <p className="mb-3 text-[12px] font-medium text-text3">Override the platform device limit for this company&apos;s employees and HR.</p>
          <CompanySessionPolicyEditor companyId={company.id} />
        </section>

        {/* Status */}
        <section className="rounded-cin-lg border border-border p-4">
          <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-text2">
            {company.active ? 'Deactivate company' : 'Reactivate company'}
          </h3>
          <p className="mt-1 text-[12.5px] font-medium leading-relaxed text-text3">
            {company.active
              ? 'Blocks every HR and employee of this company from signing in. Nothing is deleted, and you can reactivate at any time.'
              : 'Lets this company’s HR and employees sign in again.'}
          </p>
          <Button
            size="sm"
            variant={company.active ? 'danger' : 'secondary'}
            className="mt-3"
            loading={busy === 'status'}
            disabled={busy !== null}
            onClick={toggleActive}
          >
            <Power size={14} /> {company.active ? 'Deactivate' : 'Reactivate'}
          </Button>
        </section>

        {/* Data */}
        <section className="rounded-cin-lg border border-border p-4">
          <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-text2">Company data</h3>
          <p className="mt-1 text-[12.5px] font-medium leading-relaxed text-text3">
            A ZIP with the company&apos;s settings and HR activity log, a people.csv overview, and everything kept about each
            of its {plural(company.users, 'user')}. Hand it to the company when they leave, before erasing.
          </p>
          <a
            href={privacyApi.companyDataUrl(company.id)}
            download
            className="mt-3 inline-flex h-9 items-center gap-2 rounded-cin-lg border border-border2 bg-cyan-dimmer px-4 font-display text-[13px] font-bold text-text transition-colors hover:border-cyan/40 hover:text-cyan"
          >
            <Download size={14} /> Download all data (ZIP)
          </a>
        </section>

        {/* Delete */}
        <section className="rounded-cin-lg border border-rose/30 bg-rose/[0.04] p-4">
          <h3 className="flex items-center gap-1.5 text-[12px] font-extrabold uppercase tracking-wider text-rose">
            <AlertTriangle size={13} /> Erase company and all its data
          </h3>
          <p className="mt-1 text-[12.5px] font-medium leading-relaxed text-text3">
            Permanently removes this company
            {company.users > 0 ? <> and all {plural(company.users, 'user')}: their accounts, progress, quiz answers, feedback, sign-in history and emails, </> : ', '}
            its settings and its HR activity log. Series stay in the catalog. Nightly backups keep it for 14 more days, then
            it&apos;s gone everywhere. This can’t be undone, so download the data first.
          </p>
          {!confirmDelete ? (
            <Button size="sm" variant="danger" className="mt-3" disabled={busy !== null} onClick={() => setConfirmDelete(true)}>
              <Trash2 size={14} /> Erase company
            </Button>
          ) : (
            <div className="mt-3 space-y-3">
              <p className="text-[12.5px] font-medium text-text2">
                Type <strong className="text-text">{company.name}</strong> exactly to confirm.
              </p>
              <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={company.name} aria-label="Type the company name to confirm" />
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => { setConfirmDelete(false); setTyped(''); }}>Cancel</Button>
                <Button size="sm" variant="danger" loading={busy === 'delete'}
                  disabled={!confirmsName(typed, company.name) || busy !== null} onClick={remove}>
                  <Trash2 size={14} /> Erase permanently
                </Button>
              </div>
            </div>
          )}
        </section>
      </div>
    </Drawer>
  );
}
