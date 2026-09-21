'use client';

import { useEffect, useState } from 'react';
import { useForm, useFieldArray, type Control, type UseFormRegister } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Plus, Save, Trash2 } from 'lucide-react';

import { Button, Card, Field, IconButton, Input, PageHeader, Select } from '@/components/ui';
import type { Course } from '@/data/courses';
import type { QuizDef } from '@/data/quizzes';
import { courseApi, quizApi } from '@/lib/services';
import { genId } from '@/lib/services/local';
import { cn } from '@/lib/utils';

const optionSchema = z.object({
  id: z.string(),
  text: z.string().min(1, 'Required'),
  correct: z.boolean(),
});

const questionSchema = z
  .object({
    id: z.string(),
    text: z.string().min(2, 'Question is too short'),
    type: z.enum(['single', 'multi', 'truefalse']),
    options: z.array(optionSchema).min(2, 'At least two options'),
  })
  .refine((q) => q.options.some((o) => o.correct), {
    message: 'Mark at least one correct option',
    path: ['options'],
  });

const schema = z.object({
  courseSlug: z.string().min(1, 'Pick a course'),
  sectionId: z.coerce.number().int().min(1, 'Pick a lesson'),
  title: z.string().min(2, 'Title is too short'),
  passingScorePct: z.coerce.number().int().min(1).max(100),
  questions: z.array(questionSchema).min(1, 'Add at least one question'),
});

type QuizFormValues = z.infer<typeof schema>;

function newOption(): QuizFormValues['questions'][number]['options'][number] {
  return { id: genId('o'), text: '', correct: false };
}
function newQuestion(): QuizFormValues['questions'][number] {
  return { id: genId('q'), text: '', type: 'single', options: [newOption(), newOption()] };
}

interface QuizFormClientProps {
  mode: 'create' | 'edit';
  initial?: QuizDef;
  /** Platform default pass mark for a new quiz (Settings page). */
  defaultPassingScorePct?: number;
}

export function QuizFormClient({ mode, initial, defaultPassingScorePct }: QuizFormClientProps) {
  const router = useRouter();
  const [status, setStatus] = useState<'idle' | 'saving'>('idle');

  const defaults: QuizFormValues = initial
    ? {
        courseSlug: initial.courseSlug,
        sectionId: initial.sectionId,
        title: initial.title,
        passingScorePct: initial.passingScorePct,
        questions: initial.questions.map((q) => ({
          id: q.id,
          text: q.text,
          type: q.type,
          options: q.options.map((o) => ({ id: o.id, text: o.text, correct: o.correct })),
        })),
      }
    : {
        courseSlug: '',
        sectionId: 1,
        title: '',
        passingScorePct: defaultPassingScorePct ?? 70,
        questions: [newQuestion()],
      };

  const { register, control, handleSubmit, watch, setValue, formState: { errors } } =
    useForm<QuizFormValues>({ resolver: zodResolver(schema), defaultValues: defaults });

  const [courses, setCourses] = useState<Course[]>([]);
  useEffect(() => {
    courseApi.list().then((cs) => {
      setCourses(cs);
      // Default the course picker to the first course in create mode.
      if (mode === 'create' && cs[0]) setValue('courseSlug', cs[0].slug);
    });
  }, [mode, setValue]);

  const questions = useFieldArray({ control, name: 'questions' });
  const selectedCourse = courses.find((c) => c.slug === watch('courseSlug'));

  const onSubmit = async (data: QuizFormValues) => {
    setStatus('saving');
    if (mode === 'edit' && initial) await quizApi.update(initial.id, data);
    else await quizApi.create(data);
    router.push('/dashboard/admin/quizzes');
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5 py-1">
      <PageHeader
        title={mode === 'create' ? 'New Quiz' : 'Edit Quiz'}
        subtitle="Attach a quiz to a lesson. Employees take it after finishing that lesson's video and must pass to continue."
        actions={
          <>
            <Button variant="ghost" type="button" onClick={() => router.push('/dashboard/admin/quizzes')}>Cancel</Button>
            <Button type="submit" loading={status === 'saving'} disabled={status === 'saving'}>
              {status !== 'saving' && <Save size={14} />}
              {mode === 'create' ? 'Create quiz' : 'Save changes'}
            </Button>
          </>
        }
      />

      <Card padding="lg" className="space-y-5">
        <h2 className="font-display text-base font-extrabold text-text">Placement</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Course" error={errors.courseSlug?.message}>
            <Select invalid={!!errors.courseSlug} {...register('courseSlug')}>
              {courses.map((c) => <option key={c.slug} value={c.slug}>{c.title}</option>)}
            </Select>
          </Field>
          <Field label="Appears after lesson" error={errors.sectionId?.message}>
            <Select invalid={!!errors.sectionId} {...register('sectionId')}>
              {(selectedCourse?.sections ?? []).map((s) => (
                <option key={s.id} value={s.id}>{s.id}. {s.title}</option>
              ))}
            </Select>
          </Field>
          <Field label="Quiz title" error={errors.title?.message}>
            <Input placeholder="Growth Mindset Check" invalid={!!errors.title} {...register('title')} />
          </Field>
          <Field label="Pass mark (%)" hint="Score ≥ this to pass" error={errors.passingScorePct?.message}>
            <Input type="number" min={1} max={100} invalid={!!errors.passingScorePct} {...register('passingScorePct')} />
          </Field>
        </div>
      </Card>

      <Card padding="lg" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-extrabold text-text">Questions</h2>
          <Button size="sm" variant="secondary" type="button" onClick={() => questions.append(newQuestion())}>
            <Plus size={13} /> Add question
          </Button>
        </div>
        {typeof errors.questions?.message === 'string' && (
          <p className="text-[12px] font-bold text-rose">{errors.questions.message}</p>
        )}

        <ul className="space-y-4">
          {questions.fields.map((field, qIdx) => (
            <li key={field.id}>
              <QuestionEditor
                control={control}
                register={register}
                qIdx={qIdx}
                onRemove={() => questions.remove(qIdx)}
                canRemove={questions.fields.length > 1}
                errors={errors}
              />
            </li>
          ))}
        </ul>
      </Card>
    </form>
  );
}

interface QuestionEditorProps {
  control: Control<QuizFormValues>;
  register: UseFormRegister<QuizFormValues>;
  qIdx: number;
  onRemove: () => void;
  canRemove: boolean;
  errors: ReturnType<typeof useForm<QuizFormValues>>['formState']['errors'];
}

function QuestionEditor({ control, register, qIdx, onRemove, canRemove, errors }: QuestionEditorProps) {
  const options = useFieldArray({ control, name: `questions.${qIdx}.options` as const });
  const qErr = errors.questions?.[qIdx];

  return (
    <div className="rounded-cin border border-border bg-cyan-dimmer p-4 space-y-3">
      <div className="flex items-start gap-3">
        <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-cin border border-border2 bg-cyan/10 text-[12px] font-extrabold text-cyan">
          {qIdx + 1}
        </span>
        <div className="flex-1 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_140px]">
          <Field label="Question" error={qErr?.text?.message}>
            <Input placeholder="Question text" {...register(`questions.${qIdx}.text` as const)} />
          </Field>
          <Field label="Type">
            <Select {...register(`questions.${qIdx}.type` as const)}>
              <option value="single">Single choice</option>
              <option value="multi">Multiple answers</option>
              <option value="truefalse">True / False</option>
            </Select>
          </Field>
        </div>
        <IconButton type="button" aria-label="Remove question" onClick={onRemove} disabled={!canRemove}
          className="mt-6 text-rose/70 hover:text-rose"><Trash2 size={14} /></IconButton>
      </div>

      <div className="space-y-2 pl-10">
        {typeof qErr?.options?.message === 'string' && (
          <p className="text-[11.5px] font-bold text-rose">{qErr.options.message}</p>
        )}
        {options.fields.map((opt, oIdx) => (
          <div key={opt.id} className="flex items-center gap-2.5">
            <label className="flex items-center gap-1.5 text-[11px] font-bold text-text2 select-none">
              <input type="checkbox" {...register(`questions.${qIdx}.options.${oIdx}.correct` as const)}
                className="h-4 w-4 accent-[#00DCA0]" />
              <span className={cn('uppercase tracking-wider')}>Correct</span>
            </label>
            <input
              placeholder={`Option ${oIdx + 1}`}
              {...register(`questions.${qIdx}.options.${oIdx}.text` as const)}
              className="flex-1 rounded-cin border border-border bg-panel px-3 py-2 text-sm font-medium text-text outline-none placeholder:text-text3 focus:border-border2"
            />
            <IconButton type="button" aria-label="Remove option" onClick={() => options.remove(oIdx)}
              disabled={options.fields.length <= 2} className="text-rose/70 hover:text-rose">
              <Trash2 size={13} />
            </IconButton>
          </div>
        ))}
        <Button size="sm" variant="ghost" type="button" onClick={() => options.append({ id: genId('o'), text: '', correct: false })}>
          <Plus size={12} /> Add option
        </Button>
      </div>
    </div>
  );
}
