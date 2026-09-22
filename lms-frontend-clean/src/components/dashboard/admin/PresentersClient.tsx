'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle, BookOpen, CheckCircle2, ChevronLeft, ChevronRight, ExternalLink, Eye, Globe, Linkedin, Mail, Mic2,
  Pencil, Plus, Search, Trash2, Twitter, UserX, type LucideIcon,
} from 'lucide-react';

import { Avatar, Badge, Button, Card, Drawer, IconButton, Input, PageHeader, StatCard } from '@/components/ui';
import type { Presenter } from '@/data/presenters';
import { ApiError, presenterApi, type CourseAdminRow } from '@/lib/services';
import { cn } from '@/lib/utils';

type Tab = 'ALL' | 'ASSIGNED' | 'UNASSIGNED';

const PAGE_SIZE = 10;
const SOCIAL_ICON: Record<string, LucideIcon> = { linkedin: Linkedin, twitter: Twitter, website: Globe, email: Mail };
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

function Photo({ p, size }: { p: Presenter; size: 'sm' | 'lg' }) {
  if (p.photoUrl) {
    const px = size === 'lg' ? 56 : 36;
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={p.photoUrl} alt={p.name} width={px} height={px} className="shrink-0 rounded-full object-cover" style={{ width: px, height: px }} />;
  }
  return <Avatar name={p.name} size={size} tone="amber" />;
}

// ─── Page ────────────────────────────────────────────────────────────────────

export function PresentersClient({ presenters, courses }: { presenters: Presenter[]; courses: CourseAdminRow[] }) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<Tab>('ALL');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const coursesOf = useMemo(() => {
    const m = new Map<string, CourseAdminRow[]>();
    presenters.forEach((p) => m.set(p.id, courses.filter((c) => c.presenterIds.includes(p.id))));
    return m;
  }, [presenters, courses]);

  const assigned = presenters.filter((p) => (coursesOf.get(p.id)?.length ?? 0) > 0).length;
  const coursesWithout = courses.filter((c) => c.presenterIds.length === 0).length;

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return presenters.filter((p) => {
      const n = coursesOf.get(p.id)?.length ?? 0;
      return (!q || p.name.toLowerCase().includes(q) || p.title.toLowerCase().includes(q))
        && (tab === 'ALL' || (tab === 'ASSIGNED' ? n > 0 : n === 0));
    });
  }, [presenters, coursesOf, search, tab]);

  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const rows = visible.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const selected = presenters.find((p) => p.id === selectedId) ?? null;

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: 'ALL', label: 'All', count: presenters.length },
    { key: 'ASSIGNED', label: 'Presenting', count: assigned },
    { key: 'UNASSIGNED', label: 'Unassigned', count: presenters.length - assigned },
  ];

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="Presenters"
        subtitle="Manage the lecturers behind your courses and see where each one is presenting."
        actions={
          <Link
            href="/dashboard/admin/presenters/new"
            className="inline-flex h-11 items-center gap-2 rounded-cin-lg bg-gradient-to-r from-cyan to-violet px-6 font-display font-bold text-white shadow-glow transition-all hover:from-cyan/90 hover:to-violet/90 hover:shadow-glow-lg"
          >
            <Plus size={18} /> New presenter
          </Link>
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
        <StatCard icon={Mic2} tone="cyan" value={presenters.length} label="Presenters" />
        <StatCard icon={BookOpen} tone="teal" value={assigned} label="Presenting"
          hint={presenters.length ? `${Math.round((assigned / presenters.length) * 100)}% of presenters` : undefined} />
        <StatCard icon={UserX} tone="amber" value={presenters.length - assigned} label="Unassigned"
          hint={presenters.length - assigned ? 'Not attached to any course' : 'Everyone is presenting'} />
        <StatCard icon={AlertCircle} tone="violet" value={coursesWithout} label="Courses without a presenter"
          hint={coursesWithout ? 'Assign one on the course page' : 'All courses covered'} />
      </div>

      <Card padding="none" className="overflow-hidden">
        <div className="space-y-3 border-b border-border px-5 py-4">
          <Input icon={Search} placeholder="Search presenters by name or title…" value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }} aria-label="Search presenters" />
          <div role="tablist" aria-label="Filter presenters" className="flex flex-wrap gap-1.5">
            {tabs.map((t) => (
              <button
                key={t.key}
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => { setTab(t.key); setPage(1); }}
                className={cn(
                  'inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[12.5px] font-bold transition-colors',
                  tab === t.key ? 'border-border2 bg-cyan-dim text-cyan' : 'border-border text-text3 hover:border-border2 hover:text-text2',
                )}
              >
                {t.label}
                <span className="rounded-full bg-cyan/10 px-1.5 text-[11px] font-extrabold text-text3">{t.count}</span>
              </button>
            ))}
          </div>
        </div>

        {presenters.length === 0 ? (
          <div className="px-5 py-14 text-center">
            <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-cin border border-border bg-cyan-dimmer text-text3"><Mic2 size={22} /></span>
            <p className="font-display text-[15px] font-extrabold text-text">No presenters yet</p>
            <p className="mt-1 text-[12.5px] font-medium text-text3">Add a presenter, then attach them to a course.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse">
              <thead>
                <tr className="border-b border-border bg-cyan/[0.02]">
                  {[['Presenter', ''], ['Courses', ''], ['Lessons', 'text-right'], ['Links', ''], ['', '']].map(([h, a], i) => (
                    <th key={i} className={cn('px-5 py-3 text-left text-[11px] font-extrabold uppercase tracking-wider text-text3', a)}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr><td colSpan={5} className="px-5 py-12 text-center text-sm font-semibold text-text3">No presenters match these filters.</td></tr>
                ) : rows.map((p) => {
                  const theirs = coursesOf.get(p.id) ?? [];
                  return (
                    <tr
                      key={p.id}
                      tabIndex={0}
                      onClick={() => router.push(`/dashboard/admin/presenters/${p.id}`)}
                      onKeyDown={(e) => { if (e.key === 'Enter') router.push(`/dashboard/admin/presenters/${p.id}`); }}
                      className="cursor-pointer border-b border-border transition-colors last:border-0 hover:bg-cyan-dimmer focus-visible:bg-cyan-dimmer focus-visible:outline-none"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <Photo p={p} size="sm" />
                          <div className="min-w-0">
                            <div className="truncate text-[13.5px] font-bold text-text">{p.name}</div>
                            <div className="max-w-[300px] truncate text-[11.5px] font-semibold text-text3">{p.title}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        {theirs.length === 0 ? <Badge tone="amber">Unassigned</Badge> : (
                          <div className="max-w-[300px]">
                            <div className="text-[13px] font-bold text-text">{plural(theirs.length, 'course')}</div>
                            <div className="truncate text-[11.5px] font-semibold text-text3">{theirs.map((c) => c.title).join(' · ')}</div>
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right text-[13px] font-bold tabular-nums text-text">{theirs.reduce((n, c) => n + c.sections, 0)}</td>
                      <td className="px-5 py-3.5">
                        <div className="flex gap-1.5 text-text3">
                          {p.socials.length === 0 ? <span className="text-[12px] font-semibold">—</span> : p.socials.map((s, i) => {
                            const Icon = SOCIAL_ICON[s.kind] ?? Globe;
                            return <Icon key={i} size={15} />;
                          })}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <IconButton aria-label={`Quick view ${p.name}`} className="h-8 w-8" onClick={() => setSelectedId(p.id)}>
                          <Eye size={15} />
                        </IconButton>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {visible.length > 0 && (
          <div className="flex items-center justify-between border-t border-border px-5 py-3">
            <p className="text-[12px] font-bold text-text3">
              Showing {(current - 1) * PAGE_SIZE + 1}–{Math.min(current * PAGE_SIZE, visible.length)} of {visible.length}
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

      <PresenterDrawer
        key={selected?.id ?? 'none'}
        presenter={selected}
        courses={selected ? coursesOf.get(selected.id) ?? [] : []}
        onClose={() => setSelectedId(null)}
        onDone={(msg) => { setNotice(msg); setSelectedId(null); }}
      />
    </div>
  );
}

// ─── Drawer ──────────────────────────────────────────────────────────────────

function PresenterDrawer({ presenter, courses, onClose, onDone }: {
  presenter: Presenter | null;
  courses: CourseAdminRow[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!presenter) return <Drawer open={false} onClose={onClose} title="" children={null} />;

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await presenterApi.remove(presenter.id, courses.length > 0);
      startTransition(() => router.refresh());
      onDone(`${presenter.name} was deleted.`);
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open
      onClose={onClose}
      leading={<Photo p={presenter} size="lg" />}
      title={presenter.name}
      subtitle={presenter.title}
      footer={
        <div className="flex gap-2.5">
          <Button variant="secondary" className="w-full" onClick={onClose}>Close</Button>
          <Link
            href={`/dashboard/admin/presenters/${presenter.id}`}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-cin-lg bg-gradient-to-r from-cyan to-violet px-5 font-display text-[14px] font-bold text-white shadow-glow transition-all hover:shadow-glow-lg"
          >
            <Pencil size={15} /> Edit profile
          </Link>
        </div>
      }
    >
      <div className="space-y-6">
        {error && (
          <div role="alert" className="flex gap-2.5 rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">
            <AlertCircle size={15} className="mt-0.5 shrink-0" />{error}
          </div>
        )}

        <section>
          <h3 className="mb-2.5 text-[12px] font-extrabold uppercase tracking-wider text-text2">About</h3>
          <p className="whitespace-pre-line text-[13.5px] font-medium leading-relaxed text-text2">{presenter.bio}</p>
        </section>

        <section>
          <h3 className="mb-2.5 text-[12px] font-extrabold uppercase tracking-wider text-text2">Links</h3>
          {presenter.socials.length === 0 ? (
            <p className="text-[12.5px] font-medium text-text3">No links added.</p>
          ) : (
            <ul className="space-y-2">
              {presenter.socials.map((s, i) => {
                const Icon = SOCIAL_ICON[s.kind] ?? Globe;
                return (
                  <li key={i}>
                    <a href={s.href} target="_blank" rel="noopener noreferrer"
                      className="flex items-center gap-3 rounded-cin border border-border px-3.5 py-2.5 text-[13px] font-semibold text-text2 transition-colors hover:border-border2 hover:bg-cyan-dimmer">
                      <Icon size={15} className="shrink-0 text-text3" />
                      <span className="flex-1 truncate">{s.label || s.href}</span>
                      <ExternalLink size={13} className="shrink-0 text-text3" />
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section>
          <h3 className="mb-2.5 text-[12px] font-extrabold uppercase tracking-wider text-text2">Presenting in</h3>
          {courses.length === 0 ? (
            <p className="rounded-cin-lg border border-border px-4 py-3 text-[12.5px] font-medium text-text3">
              Not attached to any course yet. Open a course and pick this presenter to assign them.
            </p>
          ) : (
            <ul className="space-y-2">
              {courses.map((c) => (
                <li key={c.slug}>
                  <Link href={`/dashboard/admin/courses/${c.slug}`}
                    className="flex items-center gap-3 rounded-cin border border-border px-3.5 py-2.5 transition-colors hover:border-border2 hover:bg-cyan-dimmer">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-bold text-text">{c.title}</div>
                      <div className="text-[11.5px] font-semibold text-text3">Phase {c.phase} · {plural(c.sections, 'lesson')}</div>
                    </div>
                    <Badge tone={c.published ? 'teal' : 'neutral'} dot>{c.published ? 'Published' : 'Draft'}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-cin-lg border border-rose/30 bg-rose/[0.05] p-4">
          <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-rose">Delete presenter</h3>
          <p className="mt-1 text-[12.5px] font-medium leading-relaxed text-text3">
            {courses.length > 0
              ? `${presenter.name} presents ${plural(courses.length, 'course')}. Deleting removes them from ${courses.length === 1 ? 'it' : 'those courses'}, which will then show no presenter.`
              : 'Permanently removes this presenter profile. This can’t be undone.'}
          </p>
          {confirmDelete ? (
            <div className="mt-3 flex items-center gap-2">
              <Button size="sm" variant="danger" loading={busy} disabled={busy} onClick={remove}>
                <Trash2 size={14} /> {courses.length > 0 ? 'Remove from courses and delete' : 'Yes, delete'}
              </Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmDelete(false)}>Cancel</Button>
            </div>
          ) : (
            <Button size="sm" variant="danger" className="mt-3" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={14} /> Delete presenter
            </Button>
          )}
        </section>
      </div>
    </Drawer>
  );
}
