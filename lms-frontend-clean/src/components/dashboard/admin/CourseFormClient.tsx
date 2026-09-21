'use client';

import { useEffect, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useRouter } from 'next/navigation';
import { CheckCircle2, GripVertical, Plus, Save, Trash2 } from 'lucide-react';

import { Button, Card, Field, IconButton, Input, PageHeader, Select, Textarea } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { Course } from '@/data/courses';
import type { Presenter } from '@/data/presenters';
import { courseApi, presenterApi } from '@/lib/services';

// ─── Schema ──────────────────────────────────────────────────────────────────

const sectionSchema = z.object({
  title: z.string().min(2, 'Title is too short'),
  duration: z.string().min(2, 'e.g. "12 min"'),
});

const schema = z.object({
  slug: z.string().min(2).regex(/^[a-z0-9-]+$/, 'lowercase, hyphenated'),
  phase: z.coerce.number().int().min(1).max(20),
  title: z.string().min(2),
  subtitle: z.string().min(10),
  totalDuration: z.string().min(2),
  level: z.enum(['Foundational', 'Intermediate', 'Advanced']),
  startDate: z.string().min(8),
  videosPerRelease: z.coerce.number().int().min(1).max(10),
  releaseIntervalDays: z.coerce.number().int().min(1).max(60),
  presenterIds: z.array(z.string()),
  sections: z.array(sectionSchema).min(1, 'At least one section is required'),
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

  const { register, control, handleSubmit, watch, setValue, formState: { errors } } =
    useForm<CourseFormValues>({ resolver: zodResolver(schema), defaultValues: defaults });

  const sectionArray = useFieldArray({ control, name: 'sections' });
  const selectedPresenters = watch('presenterIds');

  const [presenters, setPresenters] = useState<Presenter[]>([]);
  useEffect(() => { presenterApi.list().then(setPresenters); }, []);

  const togglePresenter = (id: string) => {
    const set = new Set(selectedPresenters);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    setValue('presenterIds', Array.from(set), { shouldDirty: true });
  };

  const onSubmit = async (data: CourseFormValues) => {
    setStatus('saving');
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
    } catch {
      setStatus('idle');
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5 py-1">
      <PageHeader
        title={mode === 'create' ? 'New Course' : 'Edit Course'}
        subtitle={mode === 'create'
          ? 'Define the topic, schedule, and lecturer details.'
          : 'Update the course details. Changes save to the in-memory preview only.'}
        actions={
          <>
            {status === 'saved' && (
              <span className="inline-flex items-center gap-1.5 text-[12px] font-extrabold text-teal">
                <CheckCircle2 size={14} /> Saved
              </span>
            )}
            <Button variant="ghost" type="button" onClick={() => router.push('/dashboard/admin/courses')}>Cancel</Button>
            <Button type="submit" loading={status === 'saving'} disabled={status === 'saving'}>
              {status !== 'saving' && <Save size={14} />}
              {mode === 'create' ? 'Create course' : 'Save changes'}
            </Button>
          </>
        }
      />

      <Card padding="lg" className="space-y-5">
        <SectionHeading>Identity</SectionHeading>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="Title" error={errors.title?.message}>
            <Input placeholder="Leadership Skills" invalid={!!errors.title} {...register('title')} />
          </Field>
          <Field label="Slug" hint="URL-safe identifier — lowercase + hyphens" error={errors.slug?.message}>
            <Input placeholder="leadership-skills" invalid={!!errors.slug} {...register('slug')} />
          </Field>
        </div>
        <Field label="Subtitle" error={errors.subtitle?.message}>
          <Textarea rows={2} placeholder="One-line description shown on the course header." invalid={!!errors.subtitle} {...register('subtitle')} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Phase" error={errors.phase?.message}>
            <Input type="number" min={1} invalid={!!errors.phase} {...register('phase')} />
          </Field>
          <Field label="Level" error={errors.level?.message}>
            <Select invalid={!!errors.level} {...register('level')}>
              <option>Foundational</option>
              <option>Intermediate</option>
              <option>Advanced</option>
            </Select>
          </Field>
          <Field label="Total Duration" hint='e.g. "4h 30m"' error={errors.totalDuration?.message}>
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
          <Field label="Videos per release" error={errors.videosPerRelease?.message}>
            <Input type="number" min={1} max={10} invalid={!!errors.videosPerRelease} {...register('videosPerRelease')} />
          </Field>
          <Field label="Release interval (days)" error={errors.releaseIntervalDays?.message}>
            <Input type="number" min={1} max={60} invalid={!!errors.releaseIntervalDays} {...register('releaseIntervalDays')} />
          </Field>
        </div>
      </Card>

      <Card padding="lg" className="space-y-4">
        <SectionHeading>Lecturers</SectionHeading>
        <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {presenters.map((presenter) => {
            const selected = selectedPresenters.includes(presenter.id);
            return (
              <li key={presenter.id}>
                <button
                  type="button"
                  onClick={() => togglePresenter(presenter.id)}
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
      </Card>

      <Card padding="lg" className="space-y-4">
        <div className="flex items-center justify-between">
          <SectionHeading>Topics / sub-topics</SectionHeading>
          <Button size="sm" variant="secondary" type="button"
            onClick={() => sectionArray.append({ title: '', duration: '12 min' })}>
            <Plus size={13} />
            Add topic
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
                  <Field label={`Topic ${idx + 1}`} error={errors.sections?.[idx]?.title?.message}>
                    <Input placeholder="Topic title" {...register(`sections.${idx}.title` as const)} />
                  </Field>
                  <Field label="Duration" error={errors.sections?.[idx]?.duration?.message}>
                    <Input placeholder="12 min" {...register(`sections.${idx}.duration` as const)} />
                  </Field>
                  <div className="flex gap-1 pt-0 sm:pt-7">
                    <IconButton type="button" aria-label="Drag handle" className="cursor-grab"><GripVertical size={14} /></IconButton>
                    <IconButton type="button" aria-label="Remove topic" onClick={() => sectionArray.remove(idx)}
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
