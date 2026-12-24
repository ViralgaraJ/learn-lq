'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, Building, Check, CheckCircle2, ChevronRight, Inbox, Package, Pencil, Search, Users, X,
} from 'lucide-react';

import { Badge, Button, Card, Input, PageHeader, StatCard, Textarea } from '@/components/ui';
import { seatTone } from '@/components/dashboard/hr/EmployeeSeats';
import {
  ApiError, refreshSeats, seatApi, type SeatOverview, type SeatRequest, type SeatUsage,
} from '@/lib/services';
import { cn, formatDate, formatDateTime, formatRelativeTime } from '@/lib/utils';
import { CompanySeatsDrawer } from './CompanySeatsDrawer';
import { PackagesCard } from './PackagesCard';

/** Admin: every company's employee seats, HR's package requests, and the package catalogue. */
export function SeatsAdminClient({ initial }: { initial: SeatOverview }) {
  const [data, setData] = useState(initial);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [openCompany, setOpenCompany] = useState<SeatUsage | null>(null);

  const reload = useCallback(async () => {
    try {
      setData(await seatApi.overview());
    } catch { /* keep what's shown */ }
    refreshSeats();
  }, []);

  const atLimit = data.companies.filter((c) => c.remaining === 0 && c.limit > 0).length;
  const nearLimit = data.companies.filter((c) => c.remaining > 0 && c.percent >= 90).length;
  const sold = data.companies.reduce((n, c) => n + c.extraSeats, 0);
  const companies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.companies
      .filter((c) => !q || c.companyName.toLowerCase().includes(q))
      .sort((a, b) => b.percent - a.percent || a.companyName.localeCompare(b.companyName));
  }, [data.companies, search]);

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="Employee Seats"
        subtitle="How many employees each company's HR can have, the packages that add more, and HR's requests for them. Admins aren't limited."
      />

      {notice && (
        <div role="status" className="flex items-center gap-3 rounded-cin-lg border border-teal/30 bg-teal/10 px-4 py-3 text-sm font-semibold text-teal">
          <CheckCircle2 size={16} className="shrink-0" />
          <p className="flex-1">{notice}</p>
          <button onClick={() => setNotice(null)} className="text-teal/70 hover:text-teal" aria-label="Dismiss">✕</button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={Inbox} tone="amber" value={data.pending.length} label="Requests waiting"
          hint={data.pending.length ? 'Approve or decline below' : 'All caught up'} />
        <StatCard icon={AlertTriangle} tone="rose" value={atLimit} label="Companies at their limit"
          hint={nearLimit ? `${nearLimit} more above 90%` : 'None close to it'} />
        <StatCard icon={Package} tone="violet" value={sold} label="Seats from packages" hint="Across all companies" />
        <DefaultLimitCard value={data.defaultLimit} onSaved={(v) => { setData((d) => ({ ...d, defaultLimit: v })); setNotice(`Default limit set to ${v} employees.`); reload(); }} />
      </div>

      {data.pending.length > 0 && (
        <Card padding="none" className="overflow-hidden">
          <div className="flex items-center gap-2.5 border-b border-border px-5 py-4">
            <Inbox size={16} className="text-amber" />
            <h2 className="font-display text-[15px] font-extrabold text-text">Requests waiting</h2>
            <Badge tone="amber">{data.pending.length}</Badge>
          </div>
          <ul>
            {data.pending.map((r) => (
              <PendingRequest key={r.id} request={r} onDone={(msg) => { setNotice(msg); reload(); }} />
            ))}
          </ul>
        </Card>
      )}

      <Card padding="none" className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-display text-[15px] font-extrabold text-text">Companies</h2>
          <div className="sm:w-72">
            <Input icon={Search} placeholder="Search companies…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search companies" />
          </div>
        </div>
        <ul>
          {companies.length === 0 ? (
            <li className="px-5 py-10 text-center text-[13px] font-semibold text-text3">No companies match.</li>
          ) : companies.map((c) => {
            const tone = seatTone(c.percent, c.remaining);
            return (
              <li key={c.companyId} className="border-b border-border last:border-0">
                <button type="button" onClick={() => setOpenCompany(c)}
                  className="grid w-full grid-cols-[1fr_auto] items-center gap-4 px-5 py-3.5 text-left transition-colors hover:bg-cyan-dimmer md:grid-cols-[1.4fr_2fr_1fr_auto]">
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-cin border border-border bg-cyan-dimmer text-text3"><Building size={15} /></span>
                    <span className="min-w-0">
                      <span className="block truncate text-[13.5px] font-bold text-text">{c.companyName}</span>
                      <span className="block text-[11.5px] font-semibold text-text3">
                        {c.baseLimit} {c.customBase ? 'custom' : 'default'}{c.extraSeats ? ` + ${c.extraSeats} packages` : ''}
                      </span>
                    </span>
                  </span>
                  <span className="hidden md:block">
                    <span className="mb-1 flex justify-between text-[12px] font-bold">
                      <span className={tone.text}>{c.used} / {c.limit}</span>
                      <span className="text-text3">{c.percent}%</span>
                    </span>
                    <span className="block h-2 overflow-hidden rounded-full bg-border">
                      <span className={cn('block h-full rounded-full bg-gradient-to-r', tone.bar)} style={{ width: `${c.percent}%` }} />
                    </span>
                  </span>
                  <span className="hidden md:block">
                    {c.remaining === 0 ? <Badge tone="rose" dot>Full</Badge>
                      : c.percent >= 90 ? <Badge tone="amber">{c.remaining} left</Badge>
                        : <span className="text-[12.5px] font-semibold text-text3">{c.remaining} left</span>}
                  </span>
                  <ChevronRight size={15} className="text-text3" />
                </button>
              </li>
            );
          })}
        </ul>
      </Card>

      <PackagesCard packages={data.packages} onChanged={(msg) => { setNotice(msg); reload(); }} />

      {data.recent.length > 0 && (
        <Card padding="none" className="overflow-hidden">
          <h2 className="border-b border-border px-5 py-4 font-display text-[15px] font-extrabold text-text">Past requests</h2>
          <ul className="max-h-[360px] overflow-y-auto">
            {data.recent.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-5 py-3 text-[12.5px] last:border-0">
                <Badge tone={r.status === 'APPROVED' ? 'teal' : r.status === 'REJECTED' ? 'rose' : 'neutral'}>
                  {r.status === 'APPROVED' ? 'Approved' : r.status === 'REJECTED' ? 'Declined' : 'Cancelled'}
                </Badge>
                <span className="font-bold text-text">{r.companyName}</span>
                <span className="font-semibold text-text2">{r.packageName} (+{r.seats})</span>
                <span className="font-semibold text-text3">asked by {r.requestedByName} {formatDate(r.createdAt)}</span>
                {r.decidedByName && r.decidedAt && (
                  <span className="font-semibold text-text3">· {r.status === 'CANCELLED' ? 'cancelled' : 'decided'} by {r.decidedByName} {formatRelativeTime(r.decidedAt)}</span>
                )}
                {r.decisionNote && <span className="w-full pl-1 text-[12px] font-medium italic text-text3">“{r.decisionNote}”</span>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {openCompany && (
        <CompanySeatsDrawer
          company={openCompany}
          packages={data.packages}
          onClose={() => setOpenCompany(null)}
          onChanged={(usage) => {
            setData((d) => ({ ...d, companies: d.companies.map((c) => (c.companyId === usage.companyId ? usage : c)) }));
            setOpenCompany(usage);
            refreshSeats();
          }}
        />
      )}
    </div>
  );
}

function DefaultLimitCard({ value, onSaved }: { value: number; onSaved: (v: number) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(value));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setDraft(String(value)), [value]);

  const save = async () => {
    const n = Number(draft);
    if (!Number.isInteger(n) || n < 0) return setError('Enter a whole number.');
    setBusy(true);
    setError(null);
    try {
      onSaved(await seatApi.setDefaultLimit(n));
      setEditing(false);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card padding="md" className="flex flex-col justify-between gap-2">
      <div className="flex items-start justify-between gap-2">
        <span className="flex h-11 w-11 items-center justify-center rounded-cin bg-cyan/10 text-cyan"><Users size={20} /></span>
        {!editing && (
          <button type="button" onClick={() => setEditing(true)} className="inline-flex items-center gap-1 text-[12px] font-bold text-cyan hover:underline">
            <Pencil size={12} /> Change
          </button>
        )}
      </div>
      {editing ? (
        <div className="space-y-2">
          <Input type="number" min={0} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Default employee limit" />
          <div className="flex gap-1.5">
            <Button size="sm" loading={busy} disabled={busy} onClick={save}><Check size={13} /> Save</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setEditing(false); setDraft(String(value)); setError(null); }}>Cancel</Button>
          </div>
          {error && <p className="text-[11.5px] font-bold text-rose">{error}</p>}
        </div>
      ) : (
        <div>
          <p className="font-display text-[28px] font-extrabold leading-none text-text">{value}</p>
          <p className="mt-1.5 text-[13px] font-semibold text-text2">Default employee limit</p>
          <p className="text-[11.5px] font-semibold text-text3">For companies without their own</p>
        </div>
      )}
    </Card>
  );
}

function PendingRequest({ request: r, onDone }: { request: SeatRequest; onDone: (message: string) => void }) {
  const [note, setNote] = useState('');
  const [showNote, setShowNote] = useState(false);
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const u = r.usage;

  const decide = async (kind: 'approve' | 'reject') => {
    if (kind === 'reject' && !note.trim() && !showNote) { setShowNote(true); return; }
    setBusy(kind);
    setError(null);
    try {
      await (kind === 'approve' ? seatApi.approve(r.id, note.trim() || undefined) : seatApi.reject(r.id, note.trim() || undefined));
      onDone(kind === 'approve'
        ? `${r.companyName} now has ${r.seats} more seats. ${r.requestedByName} has been emailed.`
        : `${r.companyName}'s request was declined. ${r.requestedByName} has been emailed.`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <li className="space-y-3 border-b border-border px-5 py-4 last:border-0">
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-extrabold text-text">{r.companyName}</p>
          <p className="mt-0.5 text-[12.5px] font-semibold text-text2">
            {r.requestedByName} asked for <span className="text-gold">{r.packageName} (+{r.seats} employees)</span>
            {r.priceLabel ? ` · ${r.priceLabel}` : ''}
          </p>
          <p className="text-[11.5px] font-semibold text-text3" title={formatDateTime(r.createdAt)}>{formatRelativeTime(r.createdAt)}</p>
          {r.note && <p className="mt-2 whitespace-pre-line rounded-cin border border-border bg-cyan-dimmer px-3 py-2 text-[12.5px] font-medium text-text2">{r.note}</p>}
        </div>
        {u && (
          <div className="w-full sm:w-56">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-text3">Seats</p>
            <p className="text-[13px] font-bold text-text">
              {u.used} / {u.limit} <span className="text-text3">→</span> <span className="text-gold">{u.used} / {u.limit + r.seats}</span>
            </p>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-border">
              <div className={cn('h-full rounded-full bg-gradient-to-r', seatTone(u.percent, u.remaining).bar)} style={{ width: `${u.percent}%` }} />
            </div>
          </div>
        )}
      </div>
      {showNote && (
        <Textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)}
          placeholder="Note for HR (optional) — e.g. invoice number, or why it was declined." aria-label="Note for HR" />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" loading={busy === 'approve'} disabled={!!busy} onClick={() => decide('approve')}>
          <Check size={13} /> Approve & add seats
        </Button>
        <Button size="sm" variant="danger" loading={busy === 'reject'} disabled={!!busy} onClick={() => decide('reject')}>
          <X size={13} /> {showNote ? 'Decline' : 'Decline…'}
        </Button>
        {!showNote && (
          <button type="button" onClick={() => setShowNote(true)} className="text-[12px] font-bold text-text3 hover:text-text2">Add a note</button>
        )}
        <span className="text-[11.5px] font-medium text-text3">Approve once payment is arranged.</span>
      </div>
      {error && <p role="alert" className="text-[12.5px] font-bold text-rose">{error}</p>}
    </li>
  );
}
