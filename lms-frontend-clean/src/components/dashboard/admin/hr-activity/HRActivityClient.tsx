'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, CalendarClock, ChevronDown, ChevronLeft, ChevronRight, Download, Filter, History, KeyRound, Megaphone,
  MonitorSmartphone, Package, Search, UserCheck, Users, X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { Badge, Card, IconButton, Input, PageHeader, Select, StatCard } from '@/components/ui';
import {
  AUDIT_PAGE_SIZE, auditApi, auditLastSeen, markAuditSeen,
  type AuditCategory, type AuditEntry, type AuditPage, type AuditQuery, type AuditSummary,
} from '@/lib/services';
import { cn, formatDateTime, formatRelativeTime } from '@/lib/utils';

const CATEGORY: Record<AuditCategory, { label: string; icon: LucideIcon; tone: string }> = {
  EMPLOYEES: { label: 'Employees', icon: Users, tone: 'bg-cyan/10 text-cyan border-cyan/25' },
  ACCESS_REQUESTS: { label: 'Access requests', icon: UserCheck, tone: 'bg-teal/10 text-teal border-teal/25' },
  SCHEDULES: { label: 'Schedules', icon: CalendarClock, tone: 'bg-violet/10 text-violet border-violet/25' },
  DEVICES: { label: 'Devices', icon: MonitorSmartphone, tone: 'bg-amber/10 text-amber border-amber/25' },
  BROADCASTS: { label: 'Announcements', icon: Megaphone, tone: 'bg-gold/10 text-gold border-gold/25' },
  SEATS: { label: 'Seats', icon: Package, tone: 'bg-violet/10 text-violet border-violet/25' },
  ACCOUNT: { label: 'Own account', icon: KeyRound, tone: 'bg-text3/10 text-text2 border-border2' },
};

/** Actions that remove or block something get a red marker. */
const DESTRUCTIVE = new Set(['EMPLOYEE_DELETED', 'ACCESS_REQUEST_REJECTED', 'ALL_DEVICES_SIGNED_OUT']);
const SHOWN_ITEMS = 12;

interface Filters {
  q: string;
  companyId: string;
  actorId: string;
  category: AuditCategory | '';
  action: string;
  targetId: string;
  targetLabel: string;
  from: string;
  to: string;
  page: number;
}

const EMPTY: Filters = {
  q: '', companyId: '', actorId: '', category: '', action: '', targetId: '', targetLabel: '', from: '', to: '', page: 0,
};

/** yyyy-mm-dd (local) → ISO instant at local midnight, optionally a day later (exclusive "to"). */
function dayStart(date: string, plusDays = 0): string | undefined {
  if (!date) return undefined;
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d + plusDays).toISOString();
}

function toQuery(f: Filters): AuditQuery {
  return {
    q: f.q || undefined,
    companyId: f.companyId || undefined,
    actorId: f.actorId || undefined,
    category: f.category || undefined,
    action: f.action || undefined,
    targetId: f.targetId || undefined,
    from: dayStart(f.from),
    to: dayStart(f.to, 1),
    page: f.page,
    size: AUDIT_PAGE_SIZE,
  };
}

function dayLabel(d: Date): string {
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * Admin: everything HR changes, newest first. Entries are written by the backend in the
 * same transaction as the change and can't be edited or deleted.
 */
export function HRActivityClient({ initialSummary, initialPage, companies }: {
  initialSummary: AuditSummary;
  initialPage: AuditPage;
  companies: { id: string; name: string }[];
}) {
  const [summary, setSummary] = useState(initialSummary);
  const [data, setData] = useState(initialPage);
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [showFilters, setShowFilters] = useState(false);
  // Entries after the previous visit are marked "New"; this visit becomes the new mark.
  const [seenBefore, setSeenBefore] = useState<string | null>(null);
  const first = useRef(true);

  useEffect(() => {
    setSeenBefore(auditLastSeen());
    markAuditSeen(new Date().toISOString());
  }, []);

  const load = useCallback(async (f: Filters) => {
    setLoading(true);
    setError(null);
    try {
      setData(await auditApi.list(toQuery(f)));
    } catch {
      setError('Could not load HR activity. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    load(filters);
  }, [filters, load]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setFilters((f) => (f.q === search.trim() ? f : { ...f, q: search.trim(), page: 0 }));
    }, 300);
    return () => window.clearTimeout(id);
  }, [search]);

  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch, page: patch.page ?? 0 }));
  const refresh = () => {
    load(filters);
    auditApi.summary().then(setSummary).catch(() => {});
  };

  const toggle = (id: string) => setOpen((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const groups = useMemo(() => {
    const out: { label: string; entries: AuditEntry[] }[] = [];
    for (const e of data.items) {
      const label = dayLabel(new Date(e.occurredAt));
      const last = out[out.length - 1];
      if (last && last.label === label) last.entries.push(e); else out.push({ label, entries: [e] });
    }
    return out;
  }, [data.items]);

  const actions = summary.actions.filter((a) => !filters.category || a.category === filters.category);
  const activeFilters = [filters.companyId, filters.actorId, filters.action, filters.from, filters.to, filters.targetId]
    .filter(Boolean).length;
  const anyFilter = activeFilters > 0 || !!filters.category || !!filters.q;
  const pages = Math.max(1, Math.ceil(data.total / AUDIT_PAGE_SIZE));
  const top = summary.topActors30d[0];
  const exportHref = auditApi.exportUrl(toQuery(filters));

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="HR Activity"
        subtitle="Every change HR makes in the system, as it happens. Entries are recorded automatically and can't be edited or deleted."
        actions={
          <a
            href={exportHref}
            download
            className="inline-flex h-11 items-center gap-2 rounded-cin-lg border border-border2 bg-cyan-dimmer px-5 font-display text-[14px] font-bold text-text transition-colors hover:border-cyan/40 hover:text-cyan"
          >
            <Download size={16} /> Export CSV
          </a>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={Activity} tone="cyan" value={summary.last24h} label="Changes today" hint="Last 24 hours" />
        <StatCard icon={History} tone="violet" value={summary.last7d} label="This week" hint="Last 7 days" />
        <StatCard icon={CalendarClock} tone="teal" value={summary.last30d} label="This month" hint="Last 30 days" />
        <StatCard icon={Users} tone="amber" value={top ? top.count : 0} label={top ? top.name : 'Most active'}
          hint={top ? `Most active · ${top.companyName ?? ''}` : 'No HR activity yet'} />
      </div>

      <Card padding="none" className="overflow-hidden">
        <div className="space-y-3 border-b border-border px-5 py-4">
          {/* Phones: one row that scrolls sideways instead of a stack of wrapped chips. */}
          <div role="tablist" aria-label="Filter by type" className="-mx-5 flex gap-1.5 overflow-x-auto px-5 pb-0.5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 [&::-webkit-scrollbar]:hidden">
            <CategoryChip active={!filters.category} label="All" count={summary.last7d}
              onClick={() => set({ category: '', action: '' })} />
            {(Object.keys(CATEGORY) as AuditCategory[]).map((c) => (
              <CategoryChip key={c} active={filters.category === c} label={CATEGORY[c].label} icon={CATEGORY[c].icon}
                count={summary.byCategory7d[c] ?? 0} onClick={() => set({ category: c, action: '' })} />
            ))}
          </div>
          <p className="text-[11.5px] font-semibold text-text3">Counts are for the last 7 days.</p>

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <div className="min-w-0 flex-1">
              <Input icon={Search} placeholder="Search what changed, an employee, or an HR person…" value={search}
                onChange={(e) => setSearch(e.target.value)} aria-label="Search HR activity" />
            </div>
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              aria-expanded={showFilters}
              className={cn(
                'inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-cin-lg border px-4 text-[13px] font-bold transition-colors',
                showFilters || activeFilters ? 'border-border2 bg-cyan-dim text-cyan' : 'border-border text-text2 hover:border-border2',
              )}
            >
              <Filter size={14} /> Filters{activeFilters ? ` · ${activeFilters}` : ''}
            </button>
          </div>

          {showFilters && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-5">
              <Select value={filters.actorId} onChange={(e) => set({ actorId: e.target.value })} aria-label="HR person">
                <option value="">Any HR person</option>
                {summary.actors.map((a) => <option key={a.id} value={a.id}>{a.name}{a.companyName ? ` · ${a.companyName}` : ''}</option>)}
              </Select>
              <Select value={filters.companyId} onChange={(e) => set({ companyId: e.target.value })} aria-label="Company">
                <option value="">All companies</option>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
              <Select value={filters.action} onChange={(e) => set({ action: e.target.value })} aria-label="Action">
                <option value="">Any action</option>
                {actions.map((a) => <option key={a.action} value={a.action}>{a.label}</option>)}
              </Select>
              <Input type="date" value={filters.from} max={filters.to || undefined} onChange={(e) => set({ from: e.target.value })} aria-label="From date" />
              <Input type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => set({ to: e.target.value })} aria-label="To date" />
            </div>
          )}

          {(filters.targetId || anyFilter) && (
            <div className="flex flex-wrap items-center gap-2">
              {filters.targetId && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border2 bg-cyan-dim px-3 py-1 text-[12px] font-bold text-cyan">
                  Only: {filters.targetLabel}
                  <button type="button" aria-label="Show everyone" onClick={() => set({ targetId: '', targetLabel: '' })}><X size={12} /></button>
                </span>
              )}
              {anyFilter && (
                <button type="button" onClick={() => { setSearch(''); setFilters(EMPTY); }} className="text-[12px] font-bold text-text3 hover:text-text">
                  Clear all
                </button>
              )}
            </div>
          )}
        </div>

        {error && (
          <div role="alert" className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
            <p className="text-[13px] font-semibold text-rose">{error}</p>
            <button type="button" onClick={refresh} className="text-[12.5px] font-bold text-cyan hover:underline">Try again</button>
          </div>
        )}

        <div className={cn('transition-opacity', loading && 'pointer-events-none opacity-50')} aria-busy={loading}>
          {data.items.length === 0 ? (
            <div className="px-5 py-14 text-center">
              <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-cin border border-border bg-cyan-dimmer text-text3">
                <History size={22} />
              </span>
              <p className="font-display text-[15px] font-extrabold text-text">{anyFilter ? 'Nothing matches these filters' : 'No HR activity yet'}</p>
              <p className="mt-1 text-[12.5px] font-medium text-text3">
                {anyFilter ? 'Try another filter or a wider date range.' : 'Changes HR makes (adding employees, approvals, schedules…) will show here.'}
              </p>
            </div>
          ) : groups.map((g) => (
            <section key={g.label} aria-label={g.label}>
              <h2 className="sticky top-0 z-[1] border-b border-border bg-[#0C1221]/95 px-5 py-2 text-[11px] font-extrabold uppercase tracking-wider text-text3 backdrop-blur">
                {g.label}
              </h2>
              <ol>
                {g.entries.map((e) => (
                  <EntryRow
                    key={e.id}
                    entry={e}
                    expanded={open.has(e.id)}
                    isNew={!!seenBefore && e.occurredAt > seenBefore}
                    onToggle={() => toggle(e.id)}
                    onOnlyTarget={(id, label) => set({ targetId: id, targetLabel: label })}
                    onOnlyActor={(id) => { set({ actorId: id }); setShowFilters(true); }}
                  />
                ))}
              </ol>
            </section>
          ))}
        </div>

        {data.total > 0 && (
          <div className="flex items-center justify-between border-t border-border px-5 py-3">
            <p className="text-[12px] font-bold text-text3">
              Showing {data.page * AUDIT_PAGE_SIZE + 1}–{Math.min((data.page + 1) * AUDIT_PAGE_SIZE, data.total)} of {data.total.toLocaleString()}
            </p>
            {pages > 1 && (
              <div className="flex items-center gap-1.5">
                <IconButton aria-label="Previous page" className="h-8 w-8" disabled={data.page === 0 || loading}
                  onClick={() => set({ page: data.page - 1 })}><ChevronLeft size={15} /></IconButton>
                <span className="px-2 text-[12px] font-bold text-text2">{data.page + 1} / {pages}</span>
                <IconButton aria-label="Next page" className="h-8 w-8" disabled={data.page + 1 >= pages || loading}
                  onClick={() => set({ page: data.page + 1 })}><ChevronRight size={15} /></IconButton>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}

function CategoryChip({ active, label, count, icon: Icon, onClick }: {
  active: boolean; label: string; count: number; icon?: LucideIcon; onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        'inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[12.5px] font-bold transition-colors',
        active ? 'border-border2 bg-cyan-dim text-cyan' : 'border-border text-text3 hover:border-border2 hover:text-text2',
      )}
    >
      {Icon && <Icon size={13} />}
      {label}
      <span className="rounded-full bg-cyan/10 px-1.5 text-[11px] font-extrabold text-text3">{count}</span>
    </button>
  );
}

function EntryRow({ entry: e, expanded, isNew, onToggle, onOnlyTarget, onOnlyActor }: {
  entry: AuditEntry;
  expanded: boolean;
  isNew: boolean;
  onToggle: () => void;
  onOnlyTarget: (id: string, label: string) => void;
  onOnlyActor: (id: string) => void;
}) {
  const cat = CATEGORY[e.category];
  const Icon = cat.icon;
  const time = new Date(e.occurredAt);
  const detailsId = `audit-${e.id}`;
  return (
    <li className="border-b border-border last:border-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={detailsId}
        className="flex w-full items-start gap-3.5 px-5 py-3.5 text-left transition-colors hover:bg-cyan-dimmer focus-visible:bg-cyan-dimmer focus-visible:outline-none"
      >
        <span className={cn(
          'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border',
          DESTRUCTIVE.has(e.action) ? 'border-rose/25 bg-rose/10 text-rose' : cat.tone,
        )}>
          <Icon size={15} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-medium leading-snug text-text2">
            <span className="font-extrabold text-text">{e.actor.name}</span>{' '}
            <span>{lowerFirst(e.summary)}</span>
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] font-semibold text-text3">
            <span>{e.actionLabel}</span>
            {e.companyName && <><span aria-hidden>·</span><span>{e.companyName}</span></>}
            {(e.changes.length > 0 || e.items.length > 0) && (
              <><span aria-hidden>·</span><span>{e.changes.length > 0 ? `${e.changes.length} field${e.changes.length === 1 ? '' : 's'}` : `${e.items.length} item${e.items.length === 1 ? '' : 's'}`}</span></>
            )}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className="text-[12px] font-bold tabular-nums text-text2" title={formatDateTime(time.toISOString())}>
            {time.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
          </span>
          {isNew ? <Badge tone="amber" dot>New</Badge> : <span className="text-[11px] font-semibold text-text3">{formatRelativeTime(e.occurredAt)}</span>}
        </span>
        <ChevronDown size={15} className={cn('mt-2 shrink-0 text-text3 transition-transform', expanded && 'rotate-180')} />
      </button>

      {expanded && (
        <div id={detailsId} className="space-y-4 px-4 pb-5 sm:px-5 sm:pl-[70px]">
          {e.changes.length > 0 && (
            <>
            {/* Phones: each change stacked, so long values wrap instead of running off the card. */}
            <ul className="divide-y divide-border rounded-cin-lg border border-border sm:hidden">
              {e.changes.map((c, i) => (
                <li key={i} className="space-y-1 px-3.5 py-2.5 text-[12.5px]">
                  <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-text3">{c.field}</p>
                  <p className="flex gap-2 [overflow-wrap:anywhere]">
                    <span className="w-12 shrink-0 text-[11px] font-bold text-text3">Before</span>
                    <span className="min-w-0 font-medium text-rose/90">{c.from ?? <span className="text-text3">—</span>}</span>
                  </p>
                  <p className="flex gap-2 [overflow-wrap:anywhere]">
                    <span className="w-12 shrink-0 text-[11px] font-bold text-text3">After</span>
                    <span className="min-w-0 font-semibold text-teal">{c.to ?? <span className="text-text3">—</span>}</span>
                  </p>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto rounded-cin-lg border border-border sm:block">
              <table className="w-full min-w-[420px] border-collapse text-[12.5px]">
                <thead>
                  <tr className="border-b border-border bg-cyan/[0.03] text-left text-[10.5px] font-extrabold uppercase tracking-wider text-text3">
                    <th className="px-3.5 py-2">Field</th><th className="px-3.5 py-2">Before</th><th className="px-3.5 py-2">After</th>
                  </tr>
                </thead>
                <tbody>
                  {e.changes.map((c, i) => (
                    <tr key={i} className="border-b border-border last:border-0">
                      <td className="px-3.5 py-2 font-bold text-text2">{c.field}</td>
                      <td className="px-3.5 py-2 font-medium text-rose/90">{c.from ?? <span className="text-text3">—</span>}</td>
                      <td className="px-3.5 py-2 font-semibold text-teal">{c.to ?? <span className="text-text3">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}

          {e.items.length > 0 && <Items items={e.items} />}

          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-[12px] sm:grid-cols-2">
            <Meta label="When" value={time.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'medium' })} />
            <Meta label="HR person" value={
              <span>
                {e.actor.name} <span className="text-text3">({e.actor.email})</span>
                {e.actor.id && (
                  <button type="button" onClick={() => onOnlyActor(e.actor.id!)} className="ml-2 font-bold text-cyan hover:underline">
                    Only their activity
                  </button>
                )}
              </span>
            } />
            {e.target?.label && (
              <Meta label={e.target.type === 'EMPLOYEE' ? 'Employee' : e.target.type === 'BROADCAST' ? 'Announcement' : 'Target'} value={
                <span>
                  {e.target.label}
                  {e.target.id && e.target.type === 'EMPLOYEE' && (
                    <button type="button" onClick={() => onOnlyTarget(e.target!.id!, e.target!.label!.replace(/ \(.*\)$/, ''))}
                      className="ml-2 font-bold text-cyan hover:underline">
                      All changes to this employee
                    </button>
                  )}
                </span>
              } />
            )}
            <Meta label="From" value={[e.device, e.ip].filter(Boolean).join(' · ') || '—'} />
          </dl>
        </div>
      )}
    </li>
  );
}

function Items({ items }: { items: string[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, SHOWN_ITEMS);
  return (
    <div className="rounded-cin-lg border border-border bg-cyan-dimmer px-4 py-3">
      <ul className="space-y-1 text-[12.5px] font-medium text-text2">
        {shown.map((it, i) => <li key={i} className="whitespace-pre-line break-words">{it}</li>)}
      </ul>
      {items.length > SHOWN_ITEMS && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 text-[12px] font-bold text-cyan hover:underline">
          {all ? 'Show less' : `Show all ${items.length}`}
        </button>
      )}
    </div>
  );
}

function Meta({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10.5px] font-extrabold uppercase tracking-wider text-text3">{label}</dt>
      <dd className="mt-0.5 break-words font-semibold text-text2">{value}</dd>
    </div>
  );
}

/** "Added Sarah…" reads as "Hannah added Sarah…" after the name. */
function lowerFirst(s: string): string {
  return s ? s.charAt(0).toLowerCase() + s.slice(1) : s;
}
