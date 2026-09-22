'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle, AlertTriangle, BookOpen, Check, CheckCircle2, ChevronLeft, ChevronRight, ClipboardCheck, Eye, ListChecks,
  Pencil, Plus, Search, Target, Trash2, Users,
} from 'lucide-react';

import { Badge, Button, Card, Drawer, IconButton, Input, PageHeader, ProgressBar, Select, StatCard } from '@/components/ui';
import type { QuizDef } from '@/data/quizzes';
import { ApiError, quizApi, type QuizAdminRow } from '@/lib/services';
import { cn, formatDate } from '@/lib/utils';

const PAGE_SIZE = 10;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const passRate = (q: QuizAdminRow) => (q.employees ? Math.round((q.passedEmployees / q.employees) * 100) : null);

function Tile({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-cin border border-border bg-cyan-dimmer px-3.5 py-3">
      <div className="mb-1 text-[10.5px] font-extrabold uppercase tracking-wider text-text3">{label}</div>
      <div className="text-[15px] font-extrabold tabular-nums text-text">{children}</div>
    </div>
  );
}

function rateTone(rate: number | null) {
  if (rate === null) return 'text-text3';
  return rate >= 70 ? 'text-teal' : rate >= 40 ? 'text-amber' : 'text-rose';
}

// ─── Page ────────────────────────────────────────────────────────────────────

export function QuizzesClient({ quizzes, totalLessons, uncovered }: {
  quizzes: QuizAdminRow[];
  totalLessons: number;
  uncovered: number;
}) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [course, setCourse] = useState('ALL');
  const [sort, setSort] = useState<'CURRICULUM' | 'ATTEMPTS' | 'PASS'>('CURRICULUM');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selected = quizzes.find((q) => q.id === selectedId) ?? null;

  const courses = useMemo(() => {
    const m = new Map<string, string>();
    quizzes.forEach((q) => m.set(q.courseSlug, q.courseTitle));
    return Array.from(m, ([slug, title]) => ({ slug, title }));
  }, [quizzes]);

  const totals = useMemo(() => {
    const attempts = quizzes.reduce((n, q) => n + q.attempts, 0);
    const scored = quizzes.filter((q) => q.attempts > 0);
    const passed = quizzes.reduce((n, q) => n + q.passedEmployees, 0);
    const took = quizzes.reduce((n, q) => n + q.employees, 0);
    return {
      questions: quizzes.reduce((n, q) => n + q.questions, 0),
      attempts,
      avgScore: scored.length ? Math.round(scored.reduce((n, q) => n + q.avgScorePct, 0) / scored.length) : null,
      passRate: took ? Math.round((passed / took) * 100) : null,
    };
  }, [quizzes]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = quizzes.filter((r) =>
      (!q || r.title.toLowerCase().includes(q) || r.courseTitle.toLowerCase().includes(q) || r.lessonTitle.toLowerCase().includes(q))
      && (course === 'ALL' || r.courseSlug === course));
    if (sort === 'ATTEMPTS') return [...list].sort((a, b) => b.attempts - a.attempts);
    if (sort === 'PASS') return [...list].sort((a, b) => (passRate(a) ?? 101) - (passRate(b) ?? 101));
    return list; // already in curriculum order from the API
  }, [quizzes, search, course, sort]);

  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const rows = visible.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="Quizzes"
        subtitle="Author MCQ quizzes, attach each to a lesson and see how employees perform. Employees must pass to continue."
        actions={
          <Link
            href="/dashboard/admin/quizzes/new"
            className="inline-flex h-11 items-center gap-2 rounded-cin-lg bg-gradient-to-r from-cyan to-violet px-6 font-display font-bold text-white shadow-glow transition-all hover:from-cyan/90 hover:to-violet/90 hover:shadow-glow-lg"
          >
            <Plus size={18} /> New quiz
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
        <StatCard icon={ClipboardCheck} tone="cyan" value={quizzes.length} label="Quizzes"
          hint={`${totals.questions} questions in total`} />
        <StatCard icon={BookOpen} tone="violet" value={uncovered} label="Lessons without a quiz"
          hint={totalLessons ? `${totalLessons - uncovered} of ${totalLessons} lessons covered` : undefined} />
        <StatCard icon={Target} tone="teal" value={totals.passRate === null ? '—' : `${totals.passRate}%`} label="Employee pass rate"
          hint={totals.attempts ? `${plural(totals.attempts, 'attempt')} so far` : 'No attempts yet'} />
        <StatCard icon={ListChecks} tone="amber" value={totals.avgScore === null ? '—' : `${totals.avgScore}%`} label="Average score" hint="Across quizzes attempted" />
      </div>

      <Card padding="none" className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-border px-5 py-4 lg:flex-row lg:flex-wrap lg:items-center">
          <div className="flex-1">
            <Input icon={Search} placeholder="Search quizzes, courses or lessons…" value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }} aria-label="Search quizzes" />
          </div>
          <Select value={course} onChange={(e) => { setCourse(e.target.value); setPage(1); }} className="lg:w-64" aria-label="Filter by course">
            <option value="ALL">All courses</option>
            {courses.map((c) => <option key={c.slug} value={c.slug}>{c.title}</option>)}
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="lg:w-48" aria-label="Sort quizzes">
            <option value="CURRICULUM">Sort: Curriculum order</option>
            <option value="ATTEMPTS">Sort: Most attempts</option>
            <option value="PASS">Sort: Lowest pass rate</option>
          </Select>
        </div>

        {quizzes.length === 0 ? (
          <div className="px-5 py-14 text-center">
            <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-cin border border-border bg-cyan-dimmer text-text3"><ClipboardCheck size={22} /></span>
            <p className="font-display text-[15px] font-extrabold text-text">No quizzes yet</p>
            <p className="mt-1 text-[12.5px] font-medium text-text3">Create your first quiz and attach it to a lesson.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] border-collapse">
              <thead>
                <tr className="border-b border-border bg-cyan/[0.02]">
                  {[['Quiz', ''], ['Course · lesson', ''], ['Questions', 'text-right'], ['Pass mark', 'text-right'], ['Employees', 'text-right'], ['Attempts', 'text-right'], ['Pass rate', ''], ['Avg score', 'text-right'], ['', '']].map(([h, a], i) => (
                    <th key={i} className={cn('px-5 py-3 text-left text-[11px] font-extrabold uppercase tracking-wider text-text3', a)}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr><td colSpan={9} className="px-5 py-12 text-center text-sm font-semibold text-text3">No quizzes match these filters.</td></tr>
                ) : rows.map((q) => {
                  const rate = passRate(q);
                  return (
                    <tr
                      key={q.id}
                      tabIndex={0}
                      onClick={() => router.push(`/dashboard/admin/quizzes/${q.id}`)}
                      onKeyDown={(e) => { if (e.key === 'Enter') router.push(`/dashboard/admin/quizzes/${q.id}`); }}
                      className="cursor-pointer border-b border-border transition-colors last:border-0 hover:bg-cyan-dimmer focus-visible:bg-cyan-dimmer focus-visible:outline-none"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-cin bg-cyan/10 text-cyan"><ClipboardCheck size={17} /></span>
                          <div className="max-w-[240px] truncate text-[13.5px] font-bold text-text">{q.title}</div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="max-w-[260px] truncate text-[13px] font-semibold text-text2">{q.courseTitle}</div>
                        <div className="max-w-[260px] truncate text-[11.5px] font-semibold text-text3">Lesson {q.sectionId}: {q.lessonTitle}</div>
                        {!q.coursePublished && <Badge tone="neutral" className="mt-1">Draft course</Badge>}
                      </td>
                      <td className="px-5 py-3.5 text-right text-[13px] font-bold tabular-nums text-text">{q.questions}</td>
                      <td className="px-5 py-3.5 text-right text-[13px] font-bold tabular-nums text-text">{q.passingScorePct}%</td>
                      <td className="px-5 py-3.5 text-right text-[13px] font-bold tabular-nums text-text">{q.employees}</td>
                      <td className="px-5 py-3.5 text-right text-[13px] font-bold tabular-nums text-text">{q.attempts}</td>
                      <td className="px-5 py-3.5">
                        {rate === null ? <span className="text-[12px] font-semibold text-text3">—</span> : (
                          <div className="flex w-32 items-center gap-2.5">
                            <ProgressBar value={rate} className="flex-1" />
                            <span className={cn('w-9 text-right text-[12px] font-bold tabular-nums', rateTone(rate))}>{rate}%</span>
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right text-[13px] font-bold tabular-nums text-text">{q.attempts ? `${q.avgScorePct}%` : '—'}</td>
                      <td className="px-5 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <IconButton aria-label={`Quick view ${q.title}`} className="h-8 w-8" onClick={() => setSelectedId(q.id)}>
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

      <QuizDrawer
        key={selected?.id ?? 'none'}
        quiz={selected}
        onClose={() => setSelectedId(null)}
        onDone={(msg) => { setNotice(msg); setSelectedId(null); }}
      />
    </div>
  );
}

// ─── Drawer ──────────────────────────────────────────────────────────────────

function QuizDrawer({ quiz, onClose, onDone }: {
  quiz: QuizAdminRow | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [detail, setDetail] = useState<QuizDef | null>(null);
  const [detailError, setDetailError] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!quiz) return;
    quizApi.get(quiz.id).then(setDetail).catch(() => setDetailError(true));
  }, [quiz]);

  if (!quiz) return <Drawer open={false} onClose={onClose} title="" children={null} />;

  const rate = passRate(quiz);
  const hasAttempts = quiz.attempts > 0;

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await quizApi.remove(quiz.id, hasAttempts);
      startTransition(() => router.refresh());
      onDone(`${quiz.title} was deleted.`);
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
      leading={<span className="flex h-11 w-11 items-center justify-center rounded-cin-lg bg-cyan/10 text-cyan"><ClipboardCheck size={20} /></span>}
      title={quiz.title}
      subtitle={<span>{quiz.courseTitle} · Lesson {quiz.sectionId}</span>}
      footer={
        <div className="flex gap-2.5">
          <Button variant="secondary" className="w-full" onClick={onClose}>Close</Button>
          <Link
            href={`/dashboard/admin/quizzes/${quiz.id}`}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-cin-lg bg-gradient-to-r from-cyan to-violet px-5 font-display text-[14px] font-bold text-white shadow-glow transition-all hover:shadow-glow-lg"
          >
            <Pencil size={15} /> Edit quiz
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

        <p className="text-[13px] font-medium leading-relaxed text-text2">
          Attached to <strong className="text-text">Lesson {quiz.sectionId}: {quiz.lessonTitle}</strong>. Employees must score
          at least <strong className="text-text">{quiz.passingScorePct}%</strong> to continue.
          {!quiz.coursePublished && ' The course is currently a draft, so employees can’t see it yet.'}
        </p>

        <div className="grid grid-cols-2 gap-3">
          <Tile label="Questions">{quiz.questions}</Tile>
          <Tile label="Pass mark">{quiz.passingScorePct}%</Tile>
          <Tile label="Employees attempted">{quiz.employees}</Tile>
          <Tile label="Attempts">{quiz.attempts}</Tile>
        </div>

        <section>
          <h3 className="mb-2.5 text-[12px] font-extrabold uppercase tracking-wider text-text2">Results</h3>
          {hasAttempts ? (
            <div className="rounded-cin-lg border border-border p-4">
              <div className="flex items-center justify-between text-[13px] font-bold text-text">
                <span className="flex items-center gap-2"><Users size={14} className="text-text3" />{quiz.passedEmployees} of {plural(quiz.employees, 'employee')} passed</span>
                <span className={cn('tabular-nums', rateTone(rate))}>{rate}%</span>
              </div>
              <ProgressBar value={rate ?? 0} className="mt-3" />
              <p className="mt-1.5 text-[11.5px] font-semibold text-text3">
                Average score {quiz.avgScorePct}% · {(quiz.attempts / quiz.employees).toFixed(1)} attempts per employee
              </p>
              {rate !== null && rate < 40 && quiz.employees >= 3 && (
                <p className="mt-3 flex items-center gap-2 rounded-cin border border-amber/30 bg-amber/[0.07] px-3 py-2 text-[12px] font-bold text-amber">
                  <AlertTriangle size={13} className="shrink-0" /> Low pass rate. Review the questions or the lesson video.
                </p>
              )}
            </div>
          ) : (
            <p className="rounded-cin-lg border border-border px-4 py-3 text-[12.5px] font-medium text-text3">No employee has attempted this quiz yet.</p>
          )}
        </section>

        <section>
          <h3 className="mb-2.5 text-[12px] font-extrabold uppercase tracking-wider text-text2">Questions</h3>
          {detailError ? (
            <p className="text-[12.5px] font-semibold text-rose">Couldn’t load the questions.</p>
          ) : !detail ? (
            <div className="h-24 animate-pulse rounded-cin bg-cyan/[0.06]" />
          ) : (
            <ol className="space-y-3">
              {detail.questions.map((q, i) => (
                <li key={q.id} className="rounded-cin-lg border border-border p-3.5">
                  <p className="text-[13px] font-bold text-text"><span className="text-text3">{i + 1}.</span> {q.text}</p>
                  <ul className="mt-2 space-y-1">
                    {q.options.map((o) => (
                      <li key={o.id} className={cn('flex items-start gap-2 text-[12.5px] font-medium', o.correct ? 'text-teal' : 'text-text3')}>
                        {o.correct ? <Check size={14} className="mt-0.5 shrink-0" /> : <span className="mt-0.5 w-3.5 shrink-0 text-center">·</span>}
                        <span>{o.text}</span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="rounded-cin-lg border border-rose/30 bg-rose/[0.05] p-4">
          <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-rose">Delete quiz</h3>
          <p className="mt-1 text-[12.5px] font-medium leading-relaxed text-text3">
            {hasAttempts
              ? `Removes the quiz and ${plural(quiz.attempts, 'attempt')} by ${plural(quiz.employees, 'employee')}. Employees will no longer need to pass it to continue.`
              : 'Removes the quiz from its lesson. This can’t be undone.'}
          </p>
          {confirmDelete ? (
            <div className="mt-3 flex items-center gap-2">
              <Button size="sm" variant="danger" loading={busy} disabled={busy} onClick={remove}>
                <Trash2 size={14} /> {hasAttempts ? 'Delete quiz and results' : 'Yes, delete'}
              </Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmDelete(false)}>Cancel</Button>
            </div>
          ) : (
            <Button size="sm" variant="danger" className="mt-3" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={14} /> Delete quiz
            </Button>
          )}
        </section>
      </div>
    </Drawer>
  );
}
