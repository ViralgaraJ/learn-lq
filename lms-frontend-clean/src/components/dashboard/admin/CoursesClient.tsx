'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle, AlertTriangle, BookOpen, CheckCircle2, ChevronLeft, ChevronRight, Eye, EyeOff, FileQuestion, Film,
  GraduationCap, Layers, Pencil, Plus, Search, Trash2, Users,
} from 'lucide-react';

import { Badge, Button, Card, Drawer, IconButton, Input, PageHeader, RowActionsCell, ProgressBar, Select, StatCard } from '@/components/ui';
import { getCourseIcon } from '@/data/courseIcons';
import { ApiError, courseApi, type CourseAdminRow } from '@/lib/services';
import { cn, formatDate } from '@/lib/utils';

type Tab = 'ALL' | 'PUBLISHED' | 'DRAFT';
type Level = CourseAdminRow['level'];

const PAGE_SIZE = 10;
const LEVEL_TONE = { Foundational: 'teal', Intermediate: 'cyan', Advanced: 'violet' } as const;
const LEVEL_TEXT = { Foundational: 'text-teal', Intermediate: 'text-cyan', Advanced: 'text-violet' } as const;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

function Tile({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-cin border border-border bg-cyan-dimmer px-3.5 py-3">
      <div className="mb-1 text-[10.5px] font-extrabold uppercase tracking-wider text-text3">{label}</div>
      <div className="text-[15px] font-extrabold tabular-nums text-text">{children}</div>
    </div>
  );
}

function CourseIcon({ slug, size = 40 }: { slug: string; size?: number }) {
  const Icon = getCourseIcon(slug);
  return (
    <span className="flex shrink-0 items-center justify-center rounded-cin bg-cyan/10 text-cyan" style={{ width: size, height: size }}>
      <Icon size={Math.round(size * 0.47)} strokeWidth={2.2} />
    </span>
  );
}

/** What still stands between a draft and a course worth publishing. */
function readiness(c: CourseAdminRow): string[] {
  const gaps: string[] = [];
  if (c.sections === 0) gaps.push('No lessons yet');
  else if (c.videosReady < c.sections) gaps.push(`${plural(c.sections - c.videosReady, 'lesson')} without an uploaded video`);
  if (c.presenters === 0) gaps.push('No presenter assigned');
  return gaps;
}

// ─── Page ────────────────────────────────────────────────────────────────────

export function CoursesClient({ courses }: { courses: CourseAdminRow[] }) {
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<Tab>('ALL');
  const [level, setLevel] = useState<Level | 'ALL'>('ALL');
  const [page, setPage] = useState(1);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selected = courses.find((c) => c.slug === selectedSlug) ?? null;

  const totals = useMemo(() => ({
    published: courses.filter((c) => c.published).length,
    lessons: courses.reduce((n, c) => n + c.sections, 0),
    videos: courses.reduce((n, c) => n + c.videosReady, 0),
    quizzes: courses.reduce((n, c) => n + c.quizzes, 0),
    completions: courses.reduce((n, c) => n + c.completed, 0),
    employees: courses.reduce((n, c) => n + c.employees, 0),
  }), [courses]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter((c) =>
      (!q || c.title.toLowerCase().includes(q) || (c.subtitle ?? '').toLowerCase().includes(q) || c.slug.includes(q))
      && (tab === 'ALL' || (tab === 'PUBLISHED' ? c.published : !c.published))
      && (level === 'ALL' || c.level === level));
  }, [courses, search, tab, level]);

  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const rows = visible.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: 'ALL', label: 'All', count: courses.length },
    { key: 'PUBLISHED', label: 'Published', count: totals.published },
    { key: 'DRAFT', label: 'Draft', count: courses.length - totals.published },
  ];
  const videoCoverage = totals.lessons ? Math.round((totals.videos / totals.lessons) * 100) : 0;

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="Series"
        subtitle="Build the learning catalog: content, presenters, release schedule and what employees can see."
        actions={
          <Link
            href="/dashboard/admin/series/new"
            className="inline-flex h-11 items-center gap-2 rounded-cin-lg bg-gradient-to-r from-cyan to-violet px-6 font-display font-bold text-white shadow-glow transition-all hover:from-cyan/90 hover:to-violet/90 hover:shadow-glow-lg"
          >
            <Plus size={18} /> New series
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
        <StatCard icon={BookOpen} tone="cyan" value={courses.length} label="Series"
          hint={`${totals.published} published · ${courses.length - totals.published} draft`} />
        <StatCard icon={Layers} tone="violet" value={totals.lessons} label="Lessons"
          hint={`${totals.videos} with video (${videoCoverage}%)`} />
        <StatCard icon={FileQuestion} tone="amber" value={totals.quizzes} label="Quizzes" hint="Attached to lessons" />
        <StatCard icon={GraduationCap} tone="teal" value={totals.completions} label="Series completions"
          hint={`${totals.employees} series starts by employees`} />
      </div>

      <Card padding="none" className="overflow-hidden">
        <div className="space-y-3 border-b border-border px-5 py-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
            <div className="flex-1">
              <Input icon={Search} placeholder="Search series…" value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }} aria-label="Search series" />
            </div>
            <Select value={level} onChange={(e) => { setLevel(e.target.value as Level | 'ALL'); setPage(1); }} className="lg:w-48" aria-label="Filter by level">
              <option value="ALL">All levels</option>
              <option value="Foundational">Foundational</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </Select>
          </div>
          <div role="tablist" aria-label="Filter by status" className="flex flex-wrap gap-1.5">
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

        {courses.length === 0 ? (
          <div className="px-5 py-14 text-center">
            <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-cin border border-border bg-cyan-dimmer text-text3"><BookOpen size={22} /></span>
            <p className="font-display text-[15px] font-extrabold text-text">No series yet</p>
            <p className="mt-1 text-[12.5px] font-medium text-text3">Create your first series to start building the catalog.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse">
              <thead>
                <tr className="border-b border-border bg-cyan/[0.02]">
                  {[['Series', ''], ['Status', ''], ['Lessons', ''], ['Quizzes', 'text-right'], ['Learners', ''], ['Updated', 'hidden 2xl:table-cell'], ['', '']].map(([h, a], i, all) => (
                    <th key={i} className={cn('px-5 py-3 text-left text-[11px] font-extrabold uppercase tracking-wider text-text3', a, i === all.length - 1 && 'sticky right-0 z-[1] bg-[#0C1221]')}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr><td colSpan={7} className="px-5 py-12 text-center text-sm font-semibold text-text3">No series match these filters.</td></tr>
                ) : rows.map((c) => (
                  <tr
                    key={c.slug}
                    tabIndex={0}
                    onClick={() => setSelectedSlug(c.slug)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedSlug(c.slug); } }}
                    className={cn(
                      'group cursor-pointer border-b border-border transition-colors last:border-0 hover:bg-cyan-dimmer focus-visible:bg-cyan-dimmer focus-visible:outline-none',
                      !c.published && 'opacity-75',
                    )}
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <CourseIcon slug={c.slug} size={38} />
                        <div className="min-w-0">
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-text3">
                            Phase {c.phase} · <span className={LEVEL_TEXT[c.level]}>{c.level}</span>
                          </div>
                          <div className="max-w-[260px] truncate text-[13.5px] font-bold text-text">{c.title}</div>
                          {c.subtitle && <div className="max-w-[260px] truncate text-[11.5px] font-semibold text-text3">{c.subtitle}</div>}
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5"><Badge tone={c.published ? 'teal' : 'neutral'} dot>{c.published ? 'Published' : 'Draft'}</Badge></td>
                    <td className="px-5 py-3.5">
                      <div className="w-36">
                        <div className="mb-1 flex justify-between text-[11.5px] font-bold text-text2">
                          <span>{c.sections} · {c.totalDuration ?? '—'}</span>
                          <span className={c.videosReady < c.sections ? 'text-amber' : 'text-teal'}>{c.videosReady}/{c.sections} video</span>
                        </div>
                        <ProgressBar value={c.sections ? Math.round((c.videosReady / c.sections) * 100) : 0} />
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right text-[13px] font-bold tabular-nums text-text">{c.quizzes}</td>
                    <td className="px-5 py-3.5">
                      <div className="whitespace-nowrap text-[13px] font-bold tabular-nums text-text">{c.employees} started</div>
                      <div className="whitespace-nowrap text-[11.5px] font-semibold tabular-nums text-text3">{c.completed} completed</div>
                    </td>
                    <td className="hidden whitespace-nowrap px-5 py-3.5 text-[12.5px] font-semibold text-text3 2xl:table-cell">{formatDate(c.updatedAt)}</td>
                    <RowActionsCell href={`/dashboard/admin/series/${c.slug}`} label={c.title} />
                  </tr>
                ))}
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

      <CourseDrawer
        key={selected?.slug ?? 'none'}
        course={selected}
        onClose={() => setSelectedSlug(null)}
        onDone={(msg) => { setNotice(msg); setSelectedSlug(null); }}
      />
    </div>
  );
}

// ─── Drawer ──────────────────────────────────────────────────────────────────

function CourseDrawer({ course, onClose, onDone }: {
  course: CourseAdminRow | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [busy, setBusy] = useState<'publish' | 'delete' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!course) return <Drawer open={false} onClose={onClose} title="" children={null} />;

  const gaps = readiness(course);
  const started = course.employees > 0;
  // Deleting is refused while anyone (deactivated people too) has progress, not just active starters.
  const locked = started || !!course.hasLearnerData;
  const rate = course.employees ? Math.round((course.completed / course.employees) * 100) : 0;

  const run = async (kind: 'publish' | 'delete', task: () => Promise<string>) => {
    setBusy(kind);
    setError(null);
    try {
      const message = await task();
      startTransition(() => router.refresh());
      onDone(message);
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(null);
    }
  };

  const togglePublish = () => run('publish', async () => {
    await courseApi.setPublished(course.slug, !course.published);
    return course.published
      ? `${course.title} is now a draft and hidden from employees.`
      : `${course.title} is published.`;
  });

  const remove = () => run('delete', async () => {
    await courseApi.remove(course.slug);
    return `${course.title} was deleted.`;
  });

  return (
    <Drawer
      open
      onClose={onClose}
      leading={<CourseIcon slug={course.slug} size={44} />}
      title={course.title}
      subtitle={<span>Phase {course.phase} · {course.level}</span>}
      footer={
        <div className="flex gap-2.5">
          <Button variant="secondary" className="w-full" loading={busy === 'publish'} disabled={busy !== null} onClick={togglePublish}>
            {course.published ? <><EyeOff size={15} /> Unpublish</> : <><Eye size={15} /> Publish</>}
          </Button>
          <Link
            href={`/dashboard/admin/series/${course.slug}`}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-cin-lg bg-gradient-to-r from-cyan to-violet px-5 font-display text-[14px] font-bold text-white shadow-glow transition-all hover:shadow-glow-lg"
          >
            <Pencil size={15} /> Edit series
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

        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={course.published ? 'teal' : 'neutral'} dot>{course.published ? 'Published' : 'Draft'}</Badge>
          <Badge tone={LEVEL_TONE[course.level]}>{course.level}</Badge>
          <span className="text-[12px] font-semibold text-text3">Updated {formatDate(course.updatedAt)}</span>
        </div>

        {course.subtitle && <p className="text-[13.5px] font-medium leading-relaxed text-text2">{course.subtitle}</p>}

        {!course.published && (
          <div className="rounded-cin-lg border border-amber/30 bg-amber/[0.07] p-4 text-[13px] font-medium leading-relaxed text-text2">
            <p className="mb-1 font-extrabold text-amber">Draft</p>
            Hidden from employees and HR, and excluded from analytics and reminder emails until you publish it.
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Tile label="Lessons">{course.sections}</Tile>
          <Tile label="Duration">{course.totalDuration ?? '—'}</Tile>
          <Tile label="Videos ready">{course.videosReady}/{course.sections}</Tile>
          <Tile label="Quizzes">{course.quizzes}</Tile>
        </div>

        <section>
          <h3 className="mb-2.5 text-[12px] font-extrabold uppercase tracking-wider text-text2">Engagement</h3>
          {started ? (
            <div className="rounded-cin-lg border border-border p-4">
              <div className="flex items-center justify-between text-[13px] font-bold text-text">
                <span className="flex items-center gap-2"><Users size={14} className="text-text3" />{plural(course.employees, 'employee')} started</span>
                <span className="tabular-nums text-teal">{course.completed} completed</span>
              </div>
              <ProgressBar value={rate} className="mt-3" />
              <p className="mt-1.5 text-[11.5px] font-semibold text-text3">{rate}% completion rate</p>
            </div>
          ) : (
            <p className="rounded-cin-lg border border-border px-4 py-3 text-[12.5px] font-medium text-text3">No employee has started this series yet.</p>
          )}
        </section>

        <section>
          <h3 className="mb-2.5 text-[12px] font-extrabold uppercase tracking-wider text-text2">Readiness</h3>
          {gaps.length === 0 ? (
            <p className="flex items-center gap-2 rounded-cin-lg border border-teal/30 bg-teal/[0.07] px-4 py-3 text-[13px] font-bold text-teal">
              <CheckCircle2 size={15} /> Every lesson has a video and a presenter is assigned.
            </p>
          ) : (
            <ul className="space-y-2">
              {gaps.map((g) => (
                <li key={g} className="flex items-center gap-2 rounded-cin border border-amber/30 bg-amber/[0.07] px-4 py-2.5 text-[12.5px] font-bold text-amber">
                  <AlertTriangle size={14} className="shrink-0" />{g}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h3 className="mb-2.5 text-[12px] font-extrabold uppercase tracking-wider text-text2">Release schedule</h3>
          <div className="grid grid-cols-2 gap-3">
            <Tile label="Default start">{formatDate(course.startDate)}</Tile>
            <Tile label="Cadence"><span className="flex items-center gap-1.5"><Film size={14} className="text-text3" />{course.videosPerRelease} / {course.releaseIntervalDays}d</span></Tile>
          </div>
        </section>

        <section className="rounded-cin-lg border border-rose/30 bg-rose/[0.05] p-4">
          <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-rose">Delete series</h3>
          <p className="mt-1 text-[12.5px] font-medium leading-relaxed text-text3">
            {locked
              ? `${started ? `${plural(course.employees, 'employee')} already started this series` : 'People have progress in this series'}, so it can’t be deleted. Unpublish it to hide it without losing their progress.`
              : 'Permanently removes the series with its lessons, uploaded videos and quizzes. This can’t be undone.'}
          </p>
          {!locked && (confirmDelete ? (
            <div className="mt-3 flex items-center gap-2">
              <Button size="sm" variant="danger" loading={busy === 'delete'} disabled={busy !== null} onClick={remove}>
                <Trash2 size={14} /> Yes, delete permanently
              </Button>
              <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => setConfirmDelete(false)}>Cancel</Button>
            </div>
          ) : (
            <Button size="sm" variant="danger" className="mt-3" disabled={busy !== null} onClick={() => setConfirmDelete(true)}>
              <Trash2 size={14} /> Delete series
            </Button>
          ))}
        </section>
      </div>
    </Drawer>
  );
}
