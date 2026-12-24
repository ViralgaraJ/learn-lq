'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft, ChevronRight, Inbox, MessageSquareText, Search, Star, ThumbsUp,
} from 'lucide-react';

import { Avatar, Badge, Card, IconButton, Input, PageHeader, Select, StatCard } from '@/components/ui';
import { Stars } from '@/components/dashboard/shared/StarRating';
import {
  FEEDBACK_PAGE_SIZE, feedbackApi, refreshFeedbackBadge,
  type AdminFeedback, type FeedbackPage, type FeedbackSort, type FeedbackStatus, type FeedbackSummary,
} from '@/lib/services';
import { cn, formatDateTime, formatRelativeTime } from '@/lib/utils';
import { ADMIN_STATUS } from './status';
import { FeedbackDrawer } from './FeedbackDrawer';

type Tab = FeedbackStatus | 'ALL';

interface Filters {
  status?: FeedbackStatus;
  series: string;
  companyId: string;
  rating: string;
  sort: FeedbackSort;
  q: string;
  page: number;
}

const SORTS: { value: FeedbackSort; label: string }[] = [
  { value: 'NEWEST', label: 'Newest first' },
  { value: 'OLDEST', label: 'Oldest first' },
  { value: 'LOWEST', label: 'Lowest rating' },
  { value: 'HIGHEST', label: 'Highest rating' },
];

/**
 * The feedback queue: what employees said about each series they finished.
 * Admins see every company and can mark and reply; HR (`readOnly`) sees their own
 * company only (the server scopes it) and can't change anything.
 * Filters run on the server (paged), so it stays fast with any number of responses.
 */
export function AdminFeedbackClient({ initialSummary, initialPage, initialStatus, companies, readOnly = false, seriesBasePath = '/dashboard/admin/series' }: {
  initialSummary: FeedbackSummary;
  initialPage: FeedbackPage;
  initialStatus?: FeedbackStatus;
  /** The company filter; leave empty to hide it. */
  companies: { id: string; name: string }[];
  /** HR: read feedback and replies, but no marking or replying. */
  readOnly?: boolean;
  seriesBasePath?: string;
}) {
  const [summary, setSummary] = useState(initialSummary);
  const [data, setData] = useState(initialPage);
  const [filters, setFilters] = useState<Filters>({
    status: initialStatus, series: '', companyId: '', rating: '', sort: 'NEWEST', q: '', page: 0,
  });
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AdminFeedback | null>(null);
  const first = useRef(true);

  const load = useCallback(async (f: Filters) => {
    setLoading(true);
    setError(null);
    try {
      setData(await feedbackApi.list({
        status: f.status,
        series: f.series || undefined,
        companyId: f.companyId || undefined,
        rating: f.rating ? Number(f.rating) : undefined,
        q: f.q || undefined,
        sort: f.sort,
        page: f.page,
        size: FEEDBACK_PAGE_SIZE,
      }));
    } catch {
      setError('Could not load feedback. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (first.current) { first.current = false; return; } // the server rendered page 1
    load(filters);
  }, [filters, load]);

  // Search as you type, without a request per keystroke.
  useEffect(() => {
    const id = window.setTimeout(() => {
      setFilters((f) => (f.q === search.trim() ? f : { ...f, q: search.trim(), page: 0 }));
    }, 300);
    return () => window.clearTimeout(id);
  }, [search]);

  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch, page: patch.page ?? 0 }));

  const refreshSummary = () => {
    feedbackApi.summary().then(setSummary).catch(() => {});
    if (!readOnly) refreshFeedbackBadge();
  };

  /** A row changed in the drawer: update it in place and refresh the totals. */
  const updated = (f: AdminFeedback) => {
    setData((d) => ({ ...d, items: d.items.map((x) => (x.id === f.id ? f : x)) }));
    setSelected(f);
    refreshSummary();
  };

  const open = async (f: AdminFeedback) => {
    setSelected(f);
    // Opening new feedback marks it as read; "Mark as new" in the drawer undoes it.
    // HR only looks: reading is an admin's job.
    if (f.status === 'NEW' && !readOnly) {
      try { updated(await feedbackApi.markReviewed(f.id)); } catch { /* stays NEW */ }
    }
  };

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: 'NEW', label: 'New', count: summary.newCount },
    { key: 'REVIEWED', label: 'Read', count: summary.reviewedCount },
    { key: 'REPLIED', label: 'Replied', count: summary.repliedCount },
    { key: 'ALL', label: 'All', count: summary.total },
  ];
  const tab: Tab = filters.status ?? 'ALL';
  const pages = Math.max(1, Math.ceil(data.total / FEEDBACK_PAGE_SIZE));
  const maxBar = Math.max(1, ...summary.distribution);
  const rated = summary.series.filter((s) => s.count > 0);

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="Feedback"
        subtitle={readOnly
          ? 'What your employees say about each series once they finish it. Only admins can reply.'
          : 'What employees say about each series once they finish it. HR sees their own company; only admins can reply.'}
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={MessageSquareText} tone="cyan" value={summary.total} label="Responses"
          hint={summary.repliedCount ? `${summary.repliedCount} replied` : 'No replies yet'} />
        <StatCard icon={Inbox} tone="amber" value={summary.newCount} label="Waiting to be read"
          hint={summary.newCount ? (readOnly ? 'Not read by an admin yet' : 'Open one to mark it read') : 'All caught up'} />
        <StatCard icon={Star} tone="violet" value={summary.averageRating != null ? `${summary.averageRating.toFixed(1)} / 5` : '—'}
          label="Average rating" hint={summary.total ? `From ${summary.total} response${summary.total === 1 ? '' : 's'}` : undefined} />
        <StatCard icon={ThumbsUp} tone="teal" value={summary.recommendPercent != null ? `${summary.recommendPercent}%` : '—'}
          label="Would recommend" hint={summary.recommendPercent != null ? 'Of those who answered' : 'No answers yet'} />
      </div>

      {summary.total > 0 && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <Card padding="lg">
            <h2 className="mb-4 font-display text-[15px] font-extrabold text-text">Ratings</h2>
            <ul className="space-y-2.5">
              {[5, 4, 3, 2, 1].map((r) => {
                const n = summary.distribution[r - 1] ?? 0;
                const active = filters.rating === String(r);
                return (
                  <li key={r}>
                    <button
                      type="button"
                      onClick={() => set({ rating: active ? '' : String(r) })}
                      aria-pressed={active}
                      className={cn('group flex w-full items-center gap-3 rounded-cin px-1.5 py-1 text-left transition-colors hover:bg-cyan-dimmer', active && 'bg-cyan-dim')}
                    >
                      <span className="flex w-10 shrink-0 items-center gap-1 text-[12.5px] font-bold text-text2">
                        {r} <Star size={12} className="fill-gold text-gold" />
                      </span>
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-border">
                        <span className="block h-full rounded-full bg-gradient-to-r from-gold-dark to-gold-light" style={{ width: `${(n / maxBar) * 100}%` }} />
                      </span>
                      <span className="w-14 shrink-0 text-right text-[12px] font-bold tabular-nums text-text3">
                        {n} · {summary.total ? Math.round((n / summary.total) * 100) : 0}%
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card padding="none" className="overflow-hidden">
            <h2 className="border-b border-border px-5 py-4 font-display text-[15px] font-extrabold text-text">By series</h2>
            <ul className="max-h-[248px] overflow-y-auto">
              {rated.map((s) => {
                const active = filters.series === s.slug;
                return (
                  <li key={s.slug} className="border-b border-border last:border-0">
                    <button
                      type="button"
                      onClick={() => set({ series: active ? '' : s.slug })}
                      aria-pressed={active}
                      className={cn('flex w-full items-center gap-3 px-5 py-2.5 text-left transition-colors hover:bg-cyan-dimmer', active && 'bg-cyan-dim')}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-bold text-text">{s.title}</span>
                        <span className="block text-[11.5px] font-semibold text-text3">Phase {s.phase} · {s.count} response{s.count === 1 ? '' : 's'}</span>
                      </span>
                      {s.newCount > 0 && <Badge tone="amber">{s.newCount} new</Badge>}
                      <span className="flex shrink-0 items-center gap-2">
                        <Stars value={s.averageRating ?? 0} size={12} />
                        <span className="w-7 text-right text-[12.5px] font-extrabold tabular-nums text-text">{s.averageRating?.toFixed(1)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      )}

      <Card padding="none" className="overflow-hidden">
        <div className="space-y-3 border-b border-border px-5 py-4">
          {/* Phones: one row that scrolls sideways instead of wrapping. */}
          <div role="tablist" aria-label="Filter by status" className="-mx-5 flex gap-1.5 overflow-x-auto px-5 pb-0.5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 [&::-webkit-scrollbar]:hidden">
            {tabs.map((t) => (
              <button
                key={t.key}
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => set({ status: t.key === 'ALL' ? undefined : t.key })}
                className={cn(
                  'inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[12.5px] font-bold transition-colors',
                  tab === t.key ? 'border-border2 bg-cyan-dim text-cyan' : 'border-border text-text3 hover:border-border2 hover:text-text2',
                )}
              >
                {t.label}
                <span className="rounded-full bg-cyan/10 px-1.5 text-[11px] font-extrabold text-text3">{t.count}</span>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 ${companies.length > 0 ? 'xl:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))]' : 'xl:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]'}">
            <Input icon={Search} placeholder="Search name, email or comment…" value={search}
              onChange={(e) => setSearch(e.target.value)} aria-label="Search feedback" />
            <Select value={filters.series} onChange={(e) => set({ series: e.target.value })} aria-label="Filter by series">
              <option value="">All series</option>
              {summary.series.map((s) => <option key={s.slug} value={s.slug}>{s.title}</option>)}
            </Select>
            {companies.length > 0 && (
              <Select value={filters.companyId} onChange={(e) => set({ companyId: e.target.value })} aria-label="Filter by company">
                <option value="">All companies</option>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            )}
            <Select value={filters.rating} onChange={(e) => set({ rating: e.target.value })} aria-label="Filter by rating">
              <option value="">Any rating</option>
              {[5, 4, 3, 2, 1].map((r) => <option key={r} value={String(r)}>{r} star{r === 1 ? '' : 's'}</option>)}
            </Select>
            <Select value={filters.sort} onChange={(e) => set({ sort: e.target.value as FeedbackSort })} aria-label="Sort">
              {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </Select>
          </div>
        </div>

        {error && <p role="alert" className="border-b border-border px-5 py-3 text-[13px] font-semibold text-rose">{error}</p>}

        <ul className={cn('transition-opacity', loading && 'pointer-events-none opacity-50')} aria-busy={loading}>
          {data.items.length === 0 ? (
            <li className="px-5 py-14 text-center">
              <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-cin border border-border bg-cyan-dimmer text-text3">
                <MessageSquareText size={22} />
              </span>
              <p className="font-display text-[15px] font-extrabold text-text">
                {summary.total === 0 ? 'No feedback yet' : tab === 'NEW' && !filters.q && !filters.series && !filters.companyId && !filters.rating ? 'All caught up' : 'Nothing matches these filters'}
              </p>
              <p className="mt-1 text-[12.5px] font-medium text-text3">
                {summary.total === 0
                  ? 'Employees can rate a series once they finish every lesson in it.'
                  : tab === 'NEW' ? 'Every response has been read.' : 'Try another filter or search.'}
              </p>
            </li>
          ) : data.items.map((f) => {
            const st = ADMIN_STATUS[f.status];
            return (
              <li key={f.id} className="border-b border-border last:border-0">
                <button
                  type="button"
                  onClick={() => open(f)}
                  className={cn(
                    'flex w-full items-start gap-3.5 px-5 py-4 text-left transition-colors hover:bg-cyan-dimmer focus-visible:bg-cyan-dimmer focus-visible:outline-none',
                    f.status === 'NEW' && 'bg-gold/[0.03]',
                  )}
                >
                  <Avatar name={f.employee.name} src={f.employee.avatarUrl} size="sm" className="mt-0.5" />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className={cn('text-[13.5px] text-text', f.status === 'NEW' ? 'font-extrabold' : 'font-bold')}>{f.employee.name}</span>
                      <span className="text-[12px] font-semibold text-text3">
                        {f.employee.companyName}{f.employee.department ? ` · ${f.employee.department}` : ''}
                      </span>
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <Stars value={f.ratings.overall} size={13} />
                      <span className="truncate text-[12px] font-bold text-cyan">{f.series.title}</span>
                    </span>
                    <span className="mt-1.5 line-clamp-2 text-[13px] font-medium leading-relaxed text-text2">{f.comment}</span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1.5">
                    <Badge tone={st.tone} dot={f.status === 'NEW'}>{st.label}</Badge>
                    <span className="text-[11.5px] font-semibold text-text3" title={formatDateTime(f.createdAt)}>
                      {formatRelativeTime(f.createdAt)}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {data.total > 0 && (
          <div className="flex items-center justify-between border-t border-border px-5 py-3">
            <p className="text-[12px] font-bold text-text3">
              Showing {data.page * FEEDBACK_PAGE_SIZE + 1}–{Math.min((data.page + 1) * FEEDBACK_PAGE_SIZE, data.total)} of {data.total}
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

      <FeedbackDrawer
        key={selected?.id ?? 'none'}
        feedback={selected}
        onClose={() => setSelected(null)}
        onUpdated={updated}
        readOnly={readOnly}
        seriesBasePath={seriesBasePath}
      />
    </div>
  );
}
