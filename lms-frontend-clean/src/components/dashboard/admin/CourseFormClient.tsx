'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle, AlertTriangle, ArrowDown, ArrowLeft, ArrowUp, Building2, CalendarClock, CheckCircle2, Clock, Eye,
  EyeOff, Film, Lock, Plus, Rocket, Save, Trash2, X,
} from 'lucide-react';

import { Badge, Button, Card, Field, IconButton, Input, PageHeader, Select, Textarea, type BadgeTone } from '@/components/ui';
import { PresenterAvatar } from '@/components/dashboard/shared/PresenterAvatar';
import { cn, formatDate, localDateString, slugify } from '@/lib/utils';
import type { Course } from '@/data/courses';
import type { Presenter } from '@/data/presenters';
import {
  ApiError, courseApi, presenterApi, type CompanyAssignmentRow, type CourseAdminRow, type LessonUsage,
} from '@/lib/services';
import { CourseSectionNav } from './CourseSectionNav';

// ─── Durations ───────────────────────────────────────────────────────────────

/** Minutes in "12 min", "12m", "1h 30m", "1.5h", "90 minutes" or "1:05:00"; null if unreadable. */
export function parseMinutes(label: string): number | null {
  const s = label.trim().toLowerCase();
  if (!s) return null;
  const clock = /^(\d+):(\d{1,2})(?::(\d{1,2}))?$/.exec(s);
  if (clock) {
    const [a, b, c] = [Number(clock[1]), Number(clock[2]), clock[3] ? Number(clock[3]) : null];
    return c === null ? a + b / 60 : a * 60 + b + c / 60; // m:ss, or h:mm:ss
  }
  const re = /(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|seconds)\b/g;
  let total = 0;
  let matched = '';
  for (let m = re.exec(s); m; m = re.exec(s)) {
    const n = Number(m[1]);
    total += m[2].startsWith('h') ? n * 60 : m[2].startsWith('s') ? n / 60 : n;
    matched += m[0];
  }
  if (!matched) return /^\d+$/.test(s) ? Number(s) : null;
  // Reject leftovers like "12 min abc".
  return s.replace(re, '').replace(/[\s,]/g, '') === '' ? total : null;
}

export function formatMinutes(total: number): string {
  const m = Math.round(total);
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return h ? (rest ? `${h}h ${rest}m` : `${h}h`) : `${rest} min`;
}

// ─── Schema ──────────────────────────────────────────────────────────────────

const lessonSchema = z.object({
  title: z.string().trim().min(2, 'Title is too short').max(200, 'Keep it under 200 characters'),
  duration: z.string().trim().refine((v) => parseMinutes(v) !== null, 'Use a length like "12 min" or "1h 5m"'),
  /** Position when the editor loaded; null for a lesson added here. */
  from: z.number().nullable(),
});

const schema = z.object({
  slug: z.string().min(2, 'At least 2 characters').max(80).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Lowercase letters, numbers and dashes only'),
  phase: z.coerce.number<number>().int('Whole numbers only').min(1, 'At least 1').max(99, 'At most 99'),
  title: z.string().trim().min(2, 'Title is too short').max(200),
  subtitle: z.string().trim().min(10, 'At least 10 characters').max(500, 'Keep it under 500 characters'),
  /** Blank = the sum of the lesson lengths. */
  totalDuration: z.string().trim().max(40, 'Keep it short, e.g. "3h 40m"'),
  level: z.enum(['Foundational', 'Intermediate', 'Advanced']),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date'),
  videosPerRelease: z.coerce.number<number>().int().min(1, 'At least 1').max(10, 'At most 10'),
  releaseIntervalDays: z.coerce.number<number>().int().min(1, 'At least 1 day').max(60, 'At most 60 days'),
  presenterIds: z.array(z.string()),
  sections: z.array(lessonSchema).min(1, 'At least one lesson is required'),
});

export type CourseFormValues = z.infer<typeof schema>;

function toValues(c: Course): CourseFormValues {
  return {
    slug: c.slug,
    phase: c.phase,
    title: c.title,
    subtitle: c.subtitle,
    totalDuration: c.totalDuration ?? '',
    level: c.level,
    startDate: c.schedule.startDate,
    videosPerRelease: c.schedule.videosPerRelease,
    releaseIntervalDays: c.schedule.releaseIntervalDays,
    presenterIds: c.presenterIds,
    sections: c.sections.map((s) => ({ title: s.title, duration: s.duration ?? '', from: s.id })),
  };
}

const VIDEO_BADGE: Record<string, { label: string; tone: BadgeTone }> = {
  READY: { label: 'Video ready', tone: 'teal' },
  PROCESSING: { label: 'Video processing', tone: 'amber' },
  UPLOADING: { label: 'Video uploading', tone: 'amber' },
  PENDING: { label: 'Video processing', tone: 'amber' },
  FAILED: { label: 'Video failed', tone: 'rose' },
};

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ─── Component ───────────────────────────────────────────────────────────────

interface CourseFormClientProps {
  mode: 'create' | 'edit';
  initial?: Course;
  /**
   * The edit page's other sections (videos, curriculum). They render inside the same
   * container as the section tabs, so the tabs stay pinned while any of them is on screen.
   */
  children?: React.ReactNode;
  /** Platform defaults for a new course's release cadence (Settings page). */
  scheduleDefaults?: { videosPerRelease: number; releaseIntervalDays: number };
  /** Just created: show the "what next" banner. */
  created?: boolean;
}

export function CourseFormClient({ mode, initial, scheduleDefaults, children, created }: CourseFormClientProps) {
  const router = useRouter();
  const editing = mode === 'edit' && !!initial;
  const [course, setCourse] = useState<Course | undefined>(initial);
  const [status, setStatus] = useState<'idle' | 'saving'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showCreated, setShowCreated] = useState(!!created);
  // Drop ?created=1 from the address so a refresh doesn't show the banner again.
  useEffect(() => {
    if (created) window.history.replaceState(null, '', window.location.pathname + window.location.hash);
  }, [created]);
  // Auto-slug from the title only until the admin edits the slug themselves.
  const [slugTouched, setSlugTouched] = useState(editing);
  const [phaseTouched, setPhaseTouched] = useState(editing);

  const defaults: CourseFormValues = initial
    ? toValues(initial)
    : {
        slug: '',
        phase: 1,
        title: '',
        subtitle: '',
        totalDuration: '',
        level: 'Foundational',
        startDate: localDateString(),
        videosPerRelease: scheduleDefaults?.videosPerRelease ?? 2,
        releaseIntervalDays: scheduleDefaults?.releaseIntervalDays ?? 7,
        presenterIds: [],
        sections: [{ title: '', duration: '12 min', from: null }],
      };

  const {
    register, control, handleSubmit, watch, setValue, reset, setError: setFieldError,
    formState: { errors, isDirty },
  } = useForm<CourseFormValues>({ resolver: zodResolver(schema), defaultValues: defaults });

  const lessons = useFieldArray({ control, name: 'sections' });
  const values = watch();

  // ── Catalog context: other courses (phase / slug clashes), usage, access, status ──
  const [catalog, setCatalog] = useState<CourseAdminRow[] | null>(null);
  const [usage, setUsage] = useState<Record<number, LessonUsage>>({});
  const [companies, setCompanies] = useState<CompanyAssignmentRow[] | null>(null);
  const [presenters, setPresenters] = useState<Presenter[] | null>(null);

  const loadContext = useCallback(() => {
    courseApi.adminOverview().then(setCatalog).catch(() => setCatalog([]));
    if (course) {
      courseApi.lessonUsage(course.slug)
        .then((rows) => setUsage(Object.fromEntries(rows.map((r) => [r.position, r]))))
        .catch(() => setUsage({}));
      courseApi.listCompanies(course.slug).then(setCompanies).catch(() => setCompanies([]));
    }
  }, [course]);
  useEffect(() => { loadContext(); }, [loadContext]);
  useEffect(() => { presenterApi.list().then(setPresenters).catch(() => setPresenters([])); }, []);

  const others = useMemo(() => (catalog ?? []).filter((c) => c.slug !== course?.slug), [catalog, course]);
  const self = (catalog ?? []).find((c) => c.slug === course?.slug) ?? null;
  const phaseOwner = others.find((c) => c.phase === Number(values.phase)) ?? null;
  const slugTaken = !editing && (catalog ?? []).some((c) => c.slug === values.slug);
  const nextPhase = useMemo(() => {
    const used = new Set(others.map((c) => c.phase));
    let p = 1;
    while (used.has(p)) p++;
    return p;
  }, [others]);

  // New course: suggest the next free phase until the admin picks one.
  useEffect(() => {
    if (!editing && !phaseTouched && catalog) setValue('phase', nextPhase, { shouldDirty: false });
  }, [editing, phaseTouched, catalog, nextPhase, setValue]);

  // Keep the slug in sync with the title while the admin hasn't typed one themselves.
  useEffect(() => {
    if (!editing && !slugTouched) setValue('slug', slugify(values.title || ''), { shouldValidate: false });
  }, [values.title, slugTouched, editing, setValue]);

  // ── Unsaved changes: warn on tab close and on in-app links ──
  useEffect(() => {
    if (!isDirty) return;
    const onUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.getAttribute('href')?.startsWith('#')) return;
      if (!window.confirm('You have unsaved changes to this series. Leave without saving?')) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', onUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [isDirty]);

  // ── Derived helpers ──
  const lessonMinutes = values.sections.map((s) => parseMinutes(s.duration ?? ''));
  const lessonTotal = lessonMinutes.every((m) => m !== null)
    ? (lessonMinutes as number[]).reduce((t, m) => t + m, 0) : null;

  const schedule = useMemo(() => {
    const n = values.sections.length;
    const per = Number(values.videosPerRelease);
    const every = Number(values.releaseIntervalDays);
    const start = /^\d{4}-\d{2}-\d{2}$/.test(values.startDate) ? new Date(`${values.startDate}T00:00:00`) : null;
    if (!start || !per || !every || n === 0) return null;
    const releases = Math.ceil(n / per);
    const last = new Date(start);
    last.setDate(last.getDate() + (releases - 1) * every);
    const end = new Date(last);
    end.setDate(end.getDate() + every);
    return { releases, last: localDateString(last), end: localDateString(end) };
  }, [values.sections.length, values.videosPerRelease, values.releaseIntervalDays, values.startDate]);

  const selected = values.presenterIds;
  const togglePresenter = (id: string) => {
    const set = new Set(selected);
    if (set.has(id)) set.delete(id); else set.add(id);
    setValue('presenterIds', Array.from(set), { shouldDirty: true });
  };

  const cancel = () => {
    if (isDirty && !window.confirm('Discard your unsaved changes?')) return;
    if (editing) reset(toValues(course!));
    else router.push('/dashboard/admin/series');
  };

  // ── Save ──
  const onSubmit = async (data: CourseFormValues) => {
    if (phaseOwner) {
      setFieldError('phase', { message: `Phase ${data.phase} is used by “${phaseOwner.title}”` });
      return;
    }
    if (slugTaken) {
      setFieldError('slug', { message: 'Another series already uses this address' });
      return;
    }
    const totalDuration = data.totalDuration.trim() || (lessonTotal !== null ? formatMinutes(lessonTotal) : '');
    setStatus('saving');
    setError(null);
    setNotice(null);
    const input = {
      slug: data.slug,
      phase: data.phase,
      title: data.title.trim(),
      subtitle: data.subtitle.trim(),
      totalDuration,
      level: data.level,
      presenterIds: data.presenterIds,
      sections: data.sections.map((s, idx) => ({
        id: idx + 1, title: s.title.trim(), duration: s.duration.trim(), from: s.from,
      })),
      schedule: {
        startDate: data.startDate,
        videosPerRelease: data.videosPerRelease,
        releaseIntervalDays: data.releaseIntervalDays,
      },
    };
    try {
      if (!editing) {
        const createdCourse = await courseApi.create(input);
        reset(data); // not dirty any more, so leaving doesn't prompt
        router.push(`/dashboard/admin/series/${createdCourse.slug}?created=1`);
        return;
      }
      const saved = await courseApi.update(course!.slug, input);
      setCourse(saved);
      reset(toValues(saved)); // lessons now carry their new positions
      setNotice('Changes saved.');
      loadContext();
      router.refresh(); // videos section picks up added / reordered lessons
    } catch (e) {
      const message = e instanceof ApiError || e instanceof Error ? e.message : 'Could not save the series. Please try again.';
      if (/phase/i.test(message)) setFieldError('phase', { message });
      else if (/already exists/i.test(message)) setFieldError('slug', { message: 'Another series already uses this address' });
      else setError(message);
    } finally {
      setStatus('idle');
    }
  };

  // ── Publish ──
  const savedLessons = course?.sections.length ?? 0;
  const readyVideos = Object.values(usage).filter((u) => u.videoStatus === 'READY').length;
  const withAccess = (companies ?? []).filter((c) => c.assigned).length;
  const published = self?.published ?? false;
  const [publishing, setPublishing] = useState(false);

  const togglePublished = async () => {
    if (!course) return;
    if (!published) {
      if (isDirty) { setError('Save your changes before publishing.'); return; }
      const gaps = [
        readyVideos < savedLessons && `${savedLessons - readyVideos} of ${savedLessons} lessons have no ready video yet`,
        withAccess === 0 && 'no company has access yet, so nobody will see it',
      ].filter(Boolean);
      if (gaps.length && !window.confirm(`Publish anyway? ${gaps.join('; ')}.`)) return;
    } else if (!window.confirm('Unpublish this series? Employees stop seeing it, but their progress is kept.')) {
      return;
    }
    setPublishing(true);
    setError(null);
    try {
      await courseApi.setPublished(course.slug, !published);
      setNotice(published ? 'Series unpublished. It’s now a draft.' : 'Series published.');
      loadContext();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change the status.');
    } finally {
      setPublishing(false);
    }
  };

  const saving = status === 'saving';
  const title = editing ? (course!.title || 'Edit series') : 'New series';

  return (
    <div className="space-y-5 py-1">
      <Link href="/dashboard/admin/series" className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-text3 transition-colors hover:text-cyan">
        <ArrowLeft size={14} /> Back to series
      </Link>

      <PageHeader
        title={title}
        subtitle={!editing
          ? 'Define the series, its lessons, schedule and lecturers. It’s created as a draft; you upload videos and publish next.'
          : `${published ? 'Published' : 'Draft'} · Phase ${course!.phase} · ${plural(savedLessons, 'lesson')}${self ? ` · ${plural(self.employees, 'learner')}` : ''}`}
        actions={
          <>
            {editing && (
              <Button type="button" variant="secondary" loading={publishing} disabled={publishing || saving} onClick={togglePublished}>
                {!publishing && (published ? <EyeOff size={14} /> : <Rocket size={14} />)}
                {published ? 'Unpublish' : 'Publish'}
              </Button>
            )}
            <Button variant="ghost" type="button" onClick={cancel} disabled={saving}>{editing ? 'Discard' : 'Cancel'}</Button>
            <Button type="submit" form="course-details" loading={saving} disabled={saving || (editing && !isDirty)}>
              {!saving && <Save size={14} />}
              {editing ? 'Save changes' : 'Create series'}
            </Button>
          </>
        }
      />

      {showCreated && (
        <div role="status" className="flex items-start gap-3 rounded-cin-lg border border-teal/30 bg-teal/10 px-4 py-3 text-[13px] font-semibold text-teal">
          <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
          <p className="flex-1">
            Series created as a draft. Next: upload the lesson videos, give companies access, then publish it.
          </p>
          <button type="button" onClick={() => setShowCreated(false)} aria-label="Dismiss" className="text-teal/70 hover:text-teal"><X size={15} /></button>
        </div>
      )}
      {notice && (
        <div role="status" className="flex items-center gap-3 rounded-cin-lg border border-teal/30 bg-teal/10 px-4 py-3 text-[13px] font-semibold text-teal">
          <CheckCircle2 size={16} className="shrink-0" />
          <p className="flex-1">{notice}</p>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss" className="text-teal/70 hover:text-teal"><X size={15} /></button>
        </div>
      )}
      {error && (
        <div role="alert" className="flex gap-2.5 rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">
          <AlertCircle size={15} className="mt-0.5 shrink-0" />{error}
        </div>
      )}

      {editing && (
        <LaunchChecklist
          saved={!isDirty}
          lessons={savedLessons}
          readyVideos={readyVideos}
          withAccess={withAccess}
          companies={companies?.length ?? 0}
          published={published}
        />
      )}

      {editing && <CourseSectionNav />}

      <form id="course-details" onSubmit={handleSubmit(onSubmit)} noValidate className="max-w-4xl space-y-5 scroll-mt-16">
        {/* Identity */}
        <Card padding="lg" className="space-y-5">
          <SectionHeading>Identity</SectionHeading>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field label="Title" error={errors.title?.message}>
              <Input placeholder="Leadership Skills" invalid={!!errors.title} {...register('title')} />
            </Field>
            <Field
              label="Web address"
              hint={editing ? 'Can’t be changed after a series is created (links and progress depend on it).' : `/courses/${values.slug || 'your-course'}`}
              error={errors.slug?.message ?? (slugTaken ? 'Another series already uses this address' : undefined)}
            >
              <Input
                placeholder="leadership-skills"
                invalid={!!errors.slug || slugTaken}
                disabled={editing}
                {...register('slug', { onChange: () => setSlugTouched(true) })}
                icon={editing ? Lock : undefined}
              />
            </Field>
          </div>
          <Field
            label="Subtitle"
            hint={`One or two lines shown on the series page. ${values.subtitle?.length ?? 0}/500`}
            error={errors.subtitle?.message}
          >
            <Textarea rows={2} maxLength={500} placeholder="Build the mindset, discipline, and integrity every great leader stands on."
              invalid={!!errors.subtitle} {...register('subtitle')} />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field
              label="Phase"
              hint={phaseOwner ? undefined : 'Order in the catalogue; each series has its own.'}
              error={errors.phase?.message ?? (phaseOwner ? `Used by “${phaseOwner.title}”. Next free: ${nextPhase}` : undefined)}
            >
              <Input type="number" min={1} max={99} invalid={!!errors.phase || !!phaseOwner}
                {...register('phase', { onChange: () => setPhaseTouched(true) })} />
            </Field>
            <Field label="Level" error={errors.level?.message}>
              <Select invalid={!!errors.level} {...register('level')}>
                <option>Foundational</option>
                <option>Intermediate</option>
                <option>Advanced</option>
              </Select>
            </Field>
            <Field
              label="Total duration"
              error={errors.totalDuration?.message}
              hint={lessonTotal !== null
                ? `Lessons add up to ${formatMinutes(lessonTotal)}${values.totalDuration?.trim() ? '' : ' (used if left blank)'}`
                : 'e.g. "4h 30m"'}
            >
              <div className="flex gap-2">
                <Input placeholder={lessonTotal !== null ? formatMinutes(lessonTotal) : '3h 40m'} invalid={!!errors.totalDuration}
                  {...register('totalDuration')} />
                {lessonTotal !== null && values.totalDuration?.trim() && values.totalDuration !== formatMinutes(lessonTotal) && (
                  <Button type="button" size="sm" variant="secondary" className="shrink-0"
                    title="Use the sum of the lesson lengths"
                    onClick={() => setValue('totalDuration', formatMinutes(lessonTotal), { shouldDirty: true, shouldValidate: true })}>
                    Use
                  </Button>
                )}
              </div>
            </Field>
          </div>
        </Card>

        {/* Schedule */}
        <Card padding="lg" className="space-y-5">
          <div>
            <SectionHeading>Release schedule</SectionHeading>
            <p className="mt-1 text-[12.5px] font-medium text-text2">
              Lessons unlock in batches, counted from the day the series opens for each employee: their start date
              for the first series, otherwise the day they finish the series before it. Each batch is due when the next
              one unlocks. The start date here is only an example of that schedule.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Start date" error={errors.startDate?.message}>
              <Input type="date" invalid={!!errors.startDate} {...register('startDate')} />
            </Field>
            <Field label="Lessons per release" error={errors.videosPerRelease?.message}>
              <Input type="number" min={1} max={10} invalid={!!errors.videosPerRelease} {...register('videosPerRelease')} />
            </Field>
            <Field label="Days between releases" error={errors.releaseIntervalDays?.message}>
              <Input type="number" min={1} max={60} invalid={!!errors.releaseIntervalDays} {...register('releaseIntervalDays')} />
            </Field>
          </div>
          {schedule && (
            <p className="flex items-start gap-2 rounded-cin border border-border bg-cyan-dimmer px-4 py-3 text-[12.5px] font-semibold text-text2">
              <CalendarClock size={15} className="mt-0.5 shrink-0 text-cyan" />
              <span>
                {plural(values.sections.length, 'lesson')} in {plural(schedule.releases, 'release')}: the last batch unlocks
                on {formatDate(schedule.last)} and the series should be finished by {formatDate(schedule.end)}.
              </span>
            </p>
          )}
        </Card>

        {/* Lecturers */}
        <Card padding="lg" className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <SectionHeading>Lecturers</SectionHeading>
              <p className="mt-1 text-[12.5px] font-medium text-text2">Who presents this series. You can pick more than one.</p>
            </div>
            {selected.length > 0 && <Badge tone="cyan">{selected.length} selected</Badge>}
          </div>
          {presenters === null ? (
            <p className="text-[12.5px] font-medium text-text3">Loading…</p>
          ) : presenters.length === 0 ? (
            <p className="text-[12.5px] font-medium text-text3">
              No presenters yet. <Link href="/dashboard/admin/presenters/new" className="font-bold text-cyan hover:underline">Add one first</Link>.
            </p>
          ) : (
            <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {presenters.map((presenter) => {
                const on = selected.includes(presenter.id);
                return (
                  <li key={presenter.id}>
                    <button
                      type="button"
                      onClick={() => togglePresenter(presenter.id)}
                      aria-pressed={on}
                      className={cn(
                        'flex w-full items-center justify-between gap-3 rounded-cin border px-4 py-3 transition-all',
                        on ? 'border-border2 bg-cyan-dim text-cyan shadow-glow' : 'border-border text-text2 hover:border-border2',
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-3 text-left">
                        <PresenterAvatar presenter={presenter} size="sm" />
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-bold">{presenter.name}</div>
                          <div className="truncate text-[11.5px] font-semibold text-text3">{presenter.title}</div>
                        </div>
                      </div>
                      {on && <CheckCircle2 size={16} />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* Lessons */}
        <Card padding="lg" className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <SectionHeading>Lessons</SectionHeading>
              <p className="mt-1 max-w-xl text-[12.5px] font-medium text-text2">
                The order here is the order employees take them in. Reordering keeps each lesson’s video, quiz and
                progress with it. A lesson with a video, quiz or learners can’t be deleted.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {lessonTotal !== null && (
                <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-text3">
                  <Clock size={13} /> {formatMinutes(lessonTotal)}
                </span>
              )}
              <Button size="sm" variant="secondary" type="button"
                onClick={() => lessons.append({ title: '', duration: '12 min', from: null })}>
                <Plus size={13} /> Add lesson
              </Button>
            </div>
          </div>

          {errors.sections?.message && <p className="text-[12px] font-bold text-rose">{errors.sections.message}</p>}

          <ul className="space-y-3">
            {lessons.fields.map((field, idx) => {
              const from = values.sections[idx]?.from ?? null;
              const u = from !== null ? usage[from] : undefined;
              // videoStatus is omitted from the JSON when there is no video.
              const inUse = !!u && (!!u.videoStatus || u.hasQuiz || u.learners > 0);
              const video = u?.videoStatus ? VIDEO_BADGE[u.videoStatus] ?? { label: 'Video', tone: 'neutral' as BadgeTone } : null;
              return (
                <li key={field.id} className="rounded-cin border border-border bg-cyan-dimmer p-4">
                  <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-cin border border-border2 bg-cyan/10 text-[12px] font-extrabold text-cyan">
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="grid grid-cols-1 items-start gap-2 sm:grid-cols-[1fr_150px_auto]">
                        <Field label={`Lesson ${idx + 1}`} error={errors.sections?.[idx]?.title?.message}>
                          <Input placeholder="Lesson title" invalid={!!errors.sections?.[idx]?.title}
                            {...register(`sections.${idx}.title` as const)} />
                        </Field>
                        <Field label="Length" error={errors.sections?.[idx]?.duration?.message}>
                          <Input placeholder="12 min" invalid={!!errors.sections?.[idx]?.duration}
                            {...register(`sections.${idx}.duration` as const)} />
                        </Field>
                        <div className="flex gap-1 pt-0 sm:pt-7">
                          <IconButton type="button" aria-label={`Move lesson ${idx + 1} up`} onClick={() => lessons.move(idx, idx - 1)} disabled={idx === 0}>
                            <ArrowUp size={14} />
                          </IconButton>
                          <IconButton type="button" aria-label={`Move lesson ${idx + 1} down`} onClick={() => lessons.move(idx, idx + 1)}
                            disabled={idx === lessons.fields.length - 1}>
                            <ArrowDown size={14} />
                          </IconButton>
                          <IconButton
                            type="button"
                            aria-label={`Delete lesson ${idx + 1}`}
                            title={inUse ? 'This lesson has a video, quiz or learners, so it can’t be deleted.' : 'Delete lesson'}
                            onClick={() => {
                              const t = values.sections[idx]?.title?.trim();
                              if (from !== null && !window.confirm(`Delete lesson “${t || idx + 1}” when you save?`)) return;
                              lessons.remove(idx);
                            }}
                            disabled={lessons.fields.length === 1 || inUse}
                            className="text-rose/70 hover:text-rose"
                          >
                            {inUse ? <Lock size={14} /> : <Trash2 size={14} />}
                          </IconButton>
                        </div>
                      </div>
                      {editing && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {from === null ? (
                            <Badge tone="cyan">New · save, then upload its video</Badge>
                          ) : (
                            <>
                              {video
                                ? <Badge tone={video.tone}><Film size={11} /> {video.label}</Badge>
                                : <Badge tone="neutral"><Film size={11} /> No video</Badge>}
                              {u?.hasQuiz && <Badge tone="violet">Quiz</Badge>}
                              {!!u?.learners && <Badge tone="cyan">{plural(u.learners, 'learner')}</Badge>}
                              {from !== idx + 1 && <span className="text-[11.5px] font-semibold text-amber">Moved from lesson {from}</span>}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <Button size="sm" variant="ghost" type="button" onClick={() => lessons.append({ title: '', duration: '12 min', from: null })}>
            <Plus size={13} /> Add another lesson
          </Button>
        </Card>
      </form>

      {children && <div>{children}</div>}

      {editing && <DangerZone course={course!} learners={self?.employees ?? 0} published={published} />}

      {/* Unsaved-changes bar: pinned to the bottom while there is something to save. */}
      {isDirty && (
        <div className="sticky -bottom-5 z-20 -mx-4 border-t border-border bg-void/85 px-4 py-3 backdrop-blur-lg sm:-mx-6 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-[13px] font-bold text-amber">
              <AlertTriangle size={15} /> You have unsaved changes
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={cancel} disabled={saving}>Discard</Button>
              <Button type="submit" form="course-details" size="sm" loading={saving} disabled={saving}>
                {!saving && <Save size={13} />} {editing ? 'Save changes' : 'Create series'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Launch checklist ────────────────────────────────────────────────────────

function LaunchChecklist({ saved, lessons, readyVideos, withAccess, companies, published }: {
  saved: boolean; lessons: number; readyVideos: number; withAccess: number; companies: number; published: boolean;
}) {
  const items: { ok: boolean; label: string; detail: string; href?: string; icon: React.ElementType }[] = [
    { ok: saved, label: 'Details saved', detail: saved ? 'Up to date' : 'Unsaved changes', icon: Save },
    {
      ok: lessons > 0 && readyVideos === lessons, label: 'Lesson videos', icon: Film, href: '#course-videos',
      detail: `${readyVideos} of ${plural(lessons, 'lesson')} ready`,
    },
    {
      ok: withAccess > 0, label: 'Company access', icon: Building2, href: '#course-curriculum',
      detail: companies ? `${withAccess} of ${plural(companies, 'company').replace('companys', 'companies')}` : 'No companies yet',
    },
    { ok: published, label: 'Published', detail: published ? 'Visible to employees' : 'Draft: hidden from employees', icon: Eye },
  ];
  return (
    <Card padding="none">
      <ul className="grid grid-cols-1 divide-y divide-border sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        {items.map((it) => {
          const body = (
            <div className="flex items-center gap-3 px-4 py-3.5">
              <span className={cn(
                'flex h-9 w-9 shrink-0 items-center justify-center rounded-cin',
                it.ok ? 'bg-teal/10 text-teal' : 'bg-amber/10 text-amber',
              )}>
                {it.ok ? <CheckCircle2 size={16} /> : <it.icon size={16} />}
              </span>
              <div className="min-w-0">
                <div className="text-[12.5px] font-extrabold text-text">{it.label}</div>
                <div className={cn('truncate text-[11.5px] font-semibold', it.ok ? 'text-text3' : 'text-amber')}>{it.detail}</div>
              </div>
            </div>
          );
          return (
            <li key={it.label}>
              {it.href ? <a href={it.href} className="block transition-colors hover:bg-cyan-dimmer">{body}</a> : body}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// ─── Danger zone ─────────────────────────────────────────────────────────────

function DangerZone({ course, learners, published }: { course: Course; learners: number; published: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await courseApi.remove(course.slug);
      router.push('/dashboard/admin/series');
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete the series.');
      setBusy(false);
    }
  };

  return (
    <Card padding="lg" className="mt-10 max-w-4xl space-y-3 border-rose/30">
      <h2 className="flex items-center gap-2 font-display text-base font-extrabold text-rose">
        <AlertTriangle size={16} /> Danger zone
      </h2>
      {learners > 0 ? (
        <p className="text-[12.5px] font-medium text-text2">
          {plural(learners, 'employee')} {learners === 1 ? 'has' : 'have'} started this series, so it can’t be deleted
          without losing their progress. {published ? 'Unpublish it instead to hide it.' : 'It’s already a hidden draft.'}
        </p>
      ) : !open ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[12.5px] font-medium text-text2">
            Permanently delete this series with its lessons, uploaded videos and quizzes. This can’t be undone.
          </p>
          <Button type="button" variant="danger" size="sm" onClick={() => setOpen(true)}><Trash2 size={13} /> Delete series</Button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-[12.5px] font-medium text-text2">
            Type <code className="rounded bg-rose/10 px-1.5 py-0.5 text-[12px] font-bold text-rose">{course.slug}</code> to confirm.
          </p>
          <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label="Type the series address to confirm" autoFocus />
          {error && <p role="alert" className="text-[12.5px] font-bold text-rose">{error}</p>}
          <div className="flex gap-2">
            <Button type="button" variant="danger" size="sm" loading={busy} disabled={busy || confirm !== course.slug} onClick={remove}>
              <Trash2 size={13} /> Delete permanently
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => { setOpen(false); setConfirm(''); setError(null); }}>Cancel</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h2 className="font-display text-base font-extrabold text-text">{children}</h2>;
}
