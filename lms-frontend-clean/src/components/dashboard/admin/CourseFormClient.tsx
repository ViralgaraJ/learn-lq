'use client';

import { useEffect, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, ArrowDown, ArrowUp, CheckCircle2, Lock, Plus, Save, Trash2 } from 'lucide-react';

import { Button, Card, Field, IconButton, Input, PageHeader, Select, Textarea } from '@/components/ui';
import { cn, slugify } from '@/lib/utils';
import type { Course } from '@/data/courses';
import type { Presenter } from '@/data/presenters';
import { ApiError, courseApi, presenterApi } from '@/lib/services';

// ─── Schema ──────────────────────────────────────────────────────────────────

const sectionSchema = z.object({
  title: z.string().min(2, 'Title is too short'),
  duration: z.string().min(2, 'e.g. "12 min"'),
});

const schema = z.object({
  slug: z.string().min(2, 'At least 2 characters').max(80).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Lowercase letters, numbers and dashes only'),
  phase: z.coerce.number().int().min(1).max(20),
  title: z.string().min(2, 'Title is too short').max(200),
  subtitle: z.string().min(10, 'At least 10 characters').max(500),
  totalDuration: z.string().min(2),
  level: z.enum(['Foundational', 'Intermediate', 'Advanced']),
  startDate: z.string().min(8),
  videosPerRelease: z.coerce.number().int().min(1).max(10),
  releaseIntervalDays: z.coerce.number().int().min(1).max(60),
  presenterIds: z.array(z.string()),
  sections: z.array(sectionSchema).min(1, 'At least one lesson is required'),
});

export type CourseFormValues = z.infer<typeof schema>;

interface CourseFormClientProps {
  mode: 'create' | 'edit';
  initial?: Course;
  /** Platform defaults for a new course's release cadence (Settings page). */
  scheduleDefaults?: { videosPerRelease: number; releaseIntervalDays: number };
}

export function CourseFormClient({ mode, initial, scheduleDefaults }: CourseFormClientProps) {
  const router = useRouter();
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);
  // Auto-slug from the title only until the admin edits the slug themselves.
  const [slugTouched, setSlugTouched] = useState(mode === 'edit');

  const defaults: CourseFormValues = initial
    ? {
        slug: initial.slug,
        phase: initial.phase,
        title: initial.title,
        subtitle: initial.subtitle,
        totalDuration: initial.totalDuration,
        level: initial.level,
        startDate: initial.schedule.startDate,
        videosPerRelease: initial.schedule.videosPerRelease,
        releaseIntervalDays: initial.schedule.releaseIntervalDays,
        presenterIds: initial.presenterIds,
        sections: initial.sections.map((s) => ({ title: s.title, duration: s.duration })),
      }
    : {
        slug: '',
        phase: 1,
        title: '',
        subtitle: '',
        totalDuration: '',
        level: 'Foundational',
        startDate: new Date().toISOString().slice(0, 10),
        videosPerRelease: scheduleDefaults?.videosPerRelease ?? 2,
        releaseIntervalDays: scheduleDefaults?.releaseIntervalDays ?? 7,
        presenterIds: [],
        sections: [{ title: '', duration: '12 min' }],
      };

  const { register, control, handleSubmit, watch, setValue, formState: { errors, isDirty } } =
    useForm<CourseFormValues>({ resolver: zodResolver(schema), defaultValues: defaults });

  const sectionArray = useFieldArray({ control, name: 'sections' });
  const selectedPresenters = watch('presenterIds');
  const title = watch('title');

  // Keep the slug in sync with the title while the admin hasn't typed one themselves.
  useEffect(() => {
    if (mode === 'create' && !slugTouched) {
      setValue('slug', slugify(title || ''), { shouldValidate: false });
    }
  }, [title, slugTouched, mode, setValue]);

  const [presenters, setPresenters] = useState<Presenter[]>([]);
  useEffect(() => { presenterApi.list().then(setPresenters); }, []);

  const togglePresenter = (id: string) => {
    const set = new Set(selectedPresenters);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    setValue('presenterIds', Array.from(set), { shouldDirty: true });
  };

  const moveSection = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= sectionArray.fields.length) return;
    sectionArray.swap(idx, target);
  };

  const cancel = () => {
    if (isDirty && !window.confirm('Discard your unsaved changes?')) return;
    router.push('/dashboard/admin/courses');
  };

  const onSubmit = async (data: CourseFormValues) => {
    setStatus('saving');
    setError(null);
    const input = {
      slug: data.slug,
      phase: data.phase,
      title: data.title,
      subtitle: data.subtitle,
      totalDuration: data.totalDuration,
      level: data.level,
      presenterIds: data.presenterIds,
      sections: data.sections.map((s, idx) => ({
        id: idx + 1, title: s.title, duration: s.duration,
      })),
      schedule: {
        startDate: data.startDate,
        videosPerRelease: data.videosPerRelease,
        releaseIntervalDays: data.releaseIntervalDays,
      },
    };
    try {
      if (mode === 'edit' && initial) await courseApi.update(initial.slug, input);
      else await courseApi.create(input);
      setStatus('saved');
      router.push('/dashboard/admin/courses');
    } catch (e) {
      setStatus('idle');
      setError(e instanceof ApiError || e instanceof Error ? e.message : 'Could not save the course. Please try again.');
    }
  };

  return (
    <form id="course-details" onSubmit={handleSubmit(onSubmit)} className="max-w-4xl space-y-5 py-1 scroll-mt-4">
      <Link href="/dashboard/admin/courses" className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-text3 transition-colors hover:text-cyan">
        <ArrowLeft size={14} /> Back to courses
      </Link>

      <PageHeader
        title={mode === 'create' ? 'New course' : initial?.title ?? 'Edit course'}
        subtitle={mode === 'create'
          ? 'Define the topic, schedule and lecturers. You can upload lesson videos once it’s created.'
          : 'Update the course details. Videos and per-company curriculum are on their own tabs.'}
        actions={
          <>
            {status === 'saved' && (
              <span className="inline-flex items-center gap-1.5 text-[12px] font-extrabold text-teal">
                <CheckCircle2 size={14} /> Saved
              </span>
            )}
            <Button variant="ghost" type="button" onClick={cancel}>Cancel</Button>
            <Button type="submit" loading={status === 'saving'} disabled={status === 'saving'}>
              {status !== 'saving' && <Save size={14} />}
              {mode === 'create' ? 'Create course' : 'Save changes'}
            </Button>
          </>
        }
      />

      {error && (
        <div role="alert" className="flex gap-2.5 rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">
          <AlertCircle size={15} className="mt-0.5 shrink-0" />{error}
        </div>
      )}

      <Card padding="lg" className="space-y-5">
        <SectionHeading>Identity</SectionHeading>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="Title" error={errors.title?.message}>
            <Input placeholder="Leadership Skills" invalid={!!errors.title} {...register('title')} />
          </Field>
          <Field
            label="Slug"
            hint={mode === 'edit' ? 'The web address can’t be changed after a course is created.' : 'URL-safe identifier — lowercase, numbers and dashes'}
            error={errors.slug?.message}
          >
            <Input
              placeholder="leadership-skills"
              invalid={!!errors.slug}
              disabled={mode === 'edit'}
              {...register('slug', { onChange: () => setSlugTouched(true) })}
              icon={mode === 'edit' ? Lock : undefined}
            />
          </Field>
        </div>
        <Field label="Subtitle" hint="One-line description shown on the course header." error={errors.subtitle?.message}>
          <Textarea rows={2} placeholder="Build the mindset, discipline, and integrity every great leader stands on." invalid={!!errors.subtitle} {...register('subtitle')} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Phase" hint="Order in the catalog — must be unique" error={errors.phase?.message}>
            <Input type="number" min={1} invalid={!!errors.phase} {...register('phase')} />
          </Field>
          <Field label="Level" error={errors.level?.message}>
            <Select invalid={!!errors.level} {...register('level')}>
              <option>Foundational</option>
              <option>Intermediate</option>
              <option>Advanced</option>
            </Select>
          </Field>
          <Field label="Total duration" hint='e.g. "4h 30m"' error={errors.totalDuration?.message}>
            <Input placeholder="3h 40m" invalid={!!errors.totalDuration} {...register('totalDuration')} />
          </Field>
        </div>
      </Card>

      <Card padding="lg" className="space-y-5">
        <div>
          <SectionHeading>Release schedule</SectionHeading>
          <p className="mt-1 text-[12.5px] font-medium text-text2">
            Lessons unlock in batches. The deadline of one batch equals the unlock date of the next.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Start date" error={errors.startDate?.message}>
            <Input type="date" invalid={!!errors.startDate} {...register('startDate')} />
          </Field>
          <Field label="Lessons per release" error={errors.videosPerRelease?.message}>
            <Input type="number" min={1} max={10} invalid={!!errors.videosPerRelease} {...register('videosPerRelease')} />
          </Field>
          <Field label="Release interval (days)" error={errors.releaseIntervalDays?.message}>
            <Input type="number" min={1} max={60} invalid={!!errors.releaseIntervalDays} {...register('releaseIntervalDays')} />
          </Field>
        </div>
      </Card>

      <Card padding="lg" className="space-y-4">
        <div>
          <SectionHeading>Lecturers</SectionHeading>
          <p className="mt-1 text-[12.5px] font-medium text-text2">Select who presents this course. You can pick more than one.</p>
        </div>
        {presenters.length === 0 ? (
          <p className="text-[12.5px] font-medium text-text3">
            No presenters yet. <Link href="/dashboard/admin/presenters/new" className="font-bold text-cyan hover:underline">Add one first</Link>.
          </p>
        ) : (
          <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {presenters.map((presenter) => {
              const selected = selectedPresenters.includes(presenter.id);
              return (
                <li key={presenter.id}>
                  <button
                    type="button"
                    onClick={() => togglePresenter(presenter.id)}
                    aria-pressed={selected}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 rounded-cin border px-4 py-3 transition-all',
                      selected ? 'border-border2 bg-cyan-dim text-cyan shadow-glow' : 'border-border text-text2 hover:border-border2',
                    )}
                  >
                    <div className="text-left">
                      <div className="text-[13px] font-bold">{presenter.name}</div>
                      <div className="text-[11.5px] font-semibold text-text3">{presenter.title}</div>
                    </div>
                    {selected && <CheckCircle2 size={16} />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card padding="lg" className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <SectionHeading>Lessons</SectionHeading>
            <p className="mt-1 text-[12.5px] font-medium text-text2">
              The order here is the order employees see them in. Reordering is safe even after lessons have videos or quizzes.
            </p>
          </div>
          <Button size="sm" variant="secondary" type="button"
            onClick={() => sectionArray.append({ title: '', duration: '12 min' })}>
            <Plus size={13} />
            Add lesson
          </Button>
        </div>

        {errors.sections?.message && <p className="text-[12px] font-bold text-rose">{errors.sections.message}</p>}

        <ul className="space-y-3">
          {sectionArray.fields.map((field, idx) => (
            <li key={field.id} className="rounded-cin border border-border bg-cyan-dimmer p-4">
              <div className="flex items-start gap-3">
                <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-cin border border-border2 bg-cyan/10 text-[12px] font-extrabold text-cyan">
                  {idx + 1}
                </span>
                <div className="grid flex-1 grid-cols-1 items-start gap-2 sm:grid-cols-[1fr_160px_auto]">
                  <Field label={`Lesson ${idx + 1}`} error={errors.sections?.[idx]?.title?.message}>
                    <Input placeholder="Lesson title" {...register(`sections.${idx}.title` as const)} />
                  </Field>
                  <Field label="Duration" error={errors.sections?.[idx]?.duration?.message}>
                    <Input placeholder="12 min" {...register(`sections.${idx}.duration` as const)} />
                  </Field>
                  <div className="flex gap-1 pt-0 sm:pt-7">
                    <IconButton type="button" aria-label={`Move lesson ${idx + 1} up`} onClick={() => moveSection(idx, -1)} disabled={idx === 0}>
                      <ArrowUp size={14} />
                    </IconButton>
                    <IconButton type="button" aria-label={`Move lesson ${idx + 1} down`} onClick={() => moveSection(idx, 1)} disabled={idx === sectionArray.fields.length - 1}>
                      <ArrowDown size={14} />
                    </IconButton>
                    <IconButton type="button" aria-label={`Remove lesson ${idx + 1}`} onClick={() => sectionArray.remove(idx)}
                      disabled={sectionArray.fields.length === 1} className="text-rose/70 hover:text-rose">
                      <Trash2 size={14} />
                    </IconButton>
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </form>
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h2 className="font-display text-base font-extrabold text-text">{children}</h2>;
}
