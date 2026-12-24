'use client';

import { useEffect, useState } from 'react';
import { useForm, useFieldArray, type Control, type UseFormRegister, type UseFormSetValue } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, Plus, Save, Trash2 } from 'lucide-react';

import { Badge, Button, Card, Field, IconButton, Input, PageHeader, Select, Textarea } from '@/components/ui';
import type { Course } from '@/data/courses';
import type { QuizDef } from '@/data/quizzes';
import { ApiError, courseApi, quizApi } from '@/lib/services';
import { genId } from '@/lib/services/local';
import { cn } from '@/lib/utils';

const optionSchema = z.object({
  id: z.string(),
  text: z.string().min(1, 'Required').max(300),
  correct: z.boolean(),
});

const questionSchema = z
  .object({
    id: z.string(),
    text: z.string().min(2, 'Question is too short').max(500),
    type: z.enum(['single', 'multi', 'truefalse']),
    options: z.array(optionSchema).min(2, 'At least two options'),
  })
  .superRefine((q, ctx) => {
    const correctCount = q.options.filter((o) => o.correct).length;
    if (correctCount === 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Mark at least one correct option', path: ['options'] });
    } else if (q.type !== 'multi' && correctCount > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: q.type === 'truefalse' ? 'True/False can only have one correct answer' : 'Single-choice questions can only have one correct answer',
        path: ['options'],
      });
    }
  });

const schema = z.object({
  courseSlug: z.string().min(1, 'Pick a series'),
  sectionId: z.coerce.number<number>().int().min(1, 'Pick a lesson'),
  title: z.string().min(2, 'Title is too short').max(200),
  passingScorePct: z.coerce.number<number>().int().min(1).max(100),
  questions: z.array(questionSchema).min(1, 'Add at least one question'),
});

type QuizFormValues = z.infer<typeof schema>;

function newOption(text = ''): QuizFormValues['questions'][number]['options'][number] {
  return { id: genId('o'), text, correct: false };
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
  const [error, setError] = useState<string | null>(null);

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

  const { register, control, handleSubmit, watch, setValue, formState: { errors, isDirty } } =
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
  const totalQuestions = questions.fields.length;

  const cancel = () => {
    if (isDirty && !window.confirm('Discard your unsaved changes?')) return;
    router.push('/dashboard/admin/quizzes');
  };

  const onSubmit = async (data: QuizFormValues) => {
    setStatus('saving');
    setError(null);
    try {
      if (mode === 'edit' && initial) await quizApi.update(initial.id, data);
      else await quizApi.create(data);
      router.push('/dashboard/admin/quizzes');
    } catch (e) {
      setStatus('idle');
      setError(e instanceof ApiError || e instanceof Error ? e.message : 'Could not save the quiz. Please try again.');
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="max-w-4xl space-y-5 py-1">
      <Link href="/dashboard/admin/quizzes" className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-text3 transition-colors hover:text-cyan">
        <ArrowLeft size={14} /> Back to quizzes
      </Link>

      <PageHeader
        title={mode === 'create' ? 'New quiz' : initial?.title ?? 'Edit quiz'}
        subtitle="Attach a quiz to a lesson. Employees take it after finishing that lesson's video and must pass to continue."
        actions={
          <div className="hidden items-center gap-2.5 sm:flex">
            <Button variant="ghost" type="button" onClick={cancel}>Cancel</Button>
            <Button type="submit" loading={status === 'saving'} disabled={status === 'saving'}>
              {status !== 'saving' && <Save size={14} />}
              {mode === 'create' ? 'Create quiz' : 'Save changes'}
            </Button>
          </div>
        }
      />

      {error && (
        <div role="alert" className="flex gap-2.5 rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">
          <AlertCircle size={15} className="mt-0.5 shrink-0" />{error}
        </div>
      )}

      <Card padding="lg" className="space-y-5">
        <h2 className="font-display text-base font-extrabold text-text">Placement</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="Series"
            hint={mode === 'edit' ? 'Can’t be moved to another series. Delete and recreate the quiz instead.' : undefined}
          >
            <Select invalid={!!errors.courseSlug} disabled={mode === 'edit'} {...register('courseSlug')}>
              {courses.map((c) => <option key={c.slug} value={c.slug}>{c.title}</option>)}
            </Select>
          </Field>
          <Field
            label="Appears after lesson"
            hint={mode === 'edit' ? 'Can’t be moved to another lesson.' : undefined}
          >
            <Select invalid={!!errors.sectionId} disabled={mode === 'edit'} {...register('sectionId')}>
              {selectedCourse
                ? selectedCourse.sections.map((s) => <option key={s.id} value={s.id}>{s.id}. {s.title}</option>)
                : mode === 'edit' && initial && <option value={initial.sectionId}>Lesson {initial.sectionId}</option>}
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-extrabold text-text">Questions</h2>
            <p className="mt-0.5 text-[12px] font-medium text-text3">{totalQuestions} question{totalQuestions === 1 ? '' : 's'} total</p>
          </div>
          <Button size="sm" variant="secondary" type="button" onClick={() => questions.append(newQuestion())}>
            <Plus size={13} /> Add question
          </Button>
        </div>
        {typeof errors.questions?.message === 'string' && (
          <p className="text-[12px] font-bold text-rose">{errors.questions.message}</p>
        )}

        <ul className="space-y-3 sm:space-y-4">
          {questions.fields.map((field, qIdx) => (
            <li key={field.id}>
              <QuestionEditor
                control={control}
                register={register}
                setValue={setValue}
                watch={watch}
                qIdx={qIdx}
                onRemove={() => questions.remove(qIdx)}
                canRemove={questions.fields.length > 1}
                errors={errors}
              />
            </li>
          ))}
        </ul>
        <Button variant="secondary" type="button" className="w-full" onClick={() => questions.append(newQuestion())}>
          <Plus size={14} /> Add another question
        </Button>
      </Card>

      {/* Phones: save/cancel stay within reach at the bottom of the screen. */}
      <div className="sticky -bottom-5 z-20 -mx-4 flex gap-2.5 border-t border-border bg-void/85 px-4 py-3 backdrop-blur-lg sm:hidden">
        <Button variant="ghost" type="button" onClick={cancel} className="flex-1">Cancel</Button>
        <Button type="submit" loading={status === 'saving'} disabled={status === 'saving'} className="flex-[2]">
          {status !== 'saving' && <Save size={14} />}
          {mode === 'create' ? 'Create quiz' : 'Save changes'}
        </Button>
      </div>
    </form>
  );
}

interface QuestionEditorProps {
  control: Control<QuizFormValues>;
  register: UseFormRegister<QuizFormValues>;
  setValue: UseFormSetValue<QuizFormValues>;
  watch: ReturnType<typeof useForm<QuizFormValues>>['watch'];
  qIdx: number;
  onRemove: () => void;
  canRemove: boolean;
  errors: ReturnType<typeof useForm<QuizFormValues>>['formState']['errors'];
}

function QuestionEditor({ control, register, setValue, watch, qIdx, onRemove, canRemove, errors }: QuestionEditorProps) {
  const options = useFieldArray({ control, name: `questions.${qIdx}.options` as const });
  const qErr = errors.questions?.[qIdx];
  const type = watch(`questions.${qIdx}.type` as const);
  const optionsErrorMessage = typeof qErr?.options?.message === 'string' ? qErr.options.message : undefined;

  // True/False is exactly two fixed answers — lock the editor to that shape the
  // moment the admin switches to it, instead of letting them add/remove options
  // that the backend would reject anyway.
  const onTypeChange = (next: QuizFormValues['questions'][number]['type']) => {
    setValue(`questions.${qIdx}.type` as const, next, { shouldDirty: true });
    if (next === 'truefalse') {
      // Read the LIVE toggled value (fieldArray's own `fields` snapshot doesn't track keystrokes/toggles).
      const firstWasCorrect = !!watch(`questions.${qIdx}.options.0.correct` as const);
      options.replace([
        { id: genId('o'), text: 'True', correct: firstWasCorrect },
        { id: genId('o'), text: 'False', correct: !firstWasCorrect },
      ]);
    }
  };

  return (
    <div className="space-y-3 rounded-cin border border-border bg-cyan-dimmer p-3 sm:p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-cin border border-border2 bg-cyan/10 text-[12px] font-extrabold text-cyan">
            {qIdx + 1}
          </span>
          <span className="text-[12px] font-bold uppercase tracking-wider text-text2">Question {qIdx + 1}</span>
        </div>
        <IconButton type="button" aria-label={`Remove question ${qIdx + 1}`} onClick={onRemove} disabled={!canRemove}
          className="text-rose/70 hover:text-rose"><Trash2 size={14} /></IconButton>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_180px]">
        <Field error={qErr?.text?.message}>
          <Textarea
            rows={2}
            aria-label={`Question ${qIdx + 1} text`}
            placeholder="Question text"
            invalid={!!qErr?.text}
            className="min-h-[64px]"
            {...register(`questions.${qIdx}.text` as const)}
          />
        </Field>
        <Field>
          <Select aria-label="Question type" value={type} onChange={(e) => onTypeChange(e.target.value as typeof type)}>
            <option value="single">Single choice</option>
            <option value="multi">Multiple answers</option>
            <option value="truefalse">True / False</option>
          </Select>
        </Field>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-text3">Answers</span>
          {optionsErrorMessage ? (
            <p className="flex items-center gap-1.5 text-[11.5px] font-bold text-rose"><AlertCircle size={12} />{optionsErrorMessage}</p>
          ) : (
            <p className="text-[11px] font-semibold text-text3">
              {type === 'multi' ? 'Tick every correct answer.' : 'Tick the one correct answer.'}
            </p>
          )}
        </div>
        {options.fields.map((opt, oIdx) => {
          const isCorrect = !!watch(`questions.${qIdx}.options.${oIdx}.correct` as const);
          return (
            <div key={opt.id} className="flex items-center gap-2">
              <label
                title="Correct answer"
                className={cn(
                  'flex h-10 flex-shrink-0 cursor-pointer select-none items-center gap-1.5 rounded-cin border px-2.5 text-[11px] font-bold uppercase tracking-wider transition-colors',
                  isCorrect ? 'border-teal/40 bg-teal/10 text-teal' : 'border-border bg-panel text-text3 hover:border-border2',
                )}
              >
                <input
                  type={type === 'multi' ? 'checkbox' : 'radio'}
                  name={type === 'multi' ? undefined : `q${qIdx}-correct`}
                  checked={isCorrect}
                  aria-label={`Option ${oIdx + 1} is correct`}
                  onChange={(e) => {
                    if (type === 'multi') {
                      setValue(`questions.${qIdx}.options.${oIdx}.correct` as const, e.target.checked, { shouldDirty: true, shouldValidate: true });
                    } else {
                      // Single-answer types: selecting one clears the others (radio semantics).
                      options.fields.forEach((_, i) => setValue(`questions.${qIdx}.options.${i}.correct` as const, i === oIdx, { shouldDirty: true }));
                      setValue(`questions.${qIdx}.options.${oIdx}.correct` as const, true, { shouldDirty: true, shouldValidate: true });
                    }
                  }}
                  className={cn('h-4 w-4', type === 'multi' ? 'accent-[#00DCA0]' : 'accent-cyan')}
                />
                <span className="hidden sm:inline">Correct</span>
              </label>
              <input
                placeholder={`Option ${oIdx + 1}`}
                aria-label={`Option ${oIdx + 1}`}
                disabled={type === 'truefalse'}
                {...register(`questions.${qIdx}.options.${oIdx}.text` as const)}
                className="h-10 min-w-0 flex-1 rounded-cin border border-border bg-panel px-3 text-sm font-medium text-text outline-none placeholder:text-text3 focus:border-border2 disabled:opacity-60"
              />
              {type !== 'truefalse' && (
                <IconButton type="button" aria-label={`Remove option ${oIdx + 1}`} onClick={() => options.remove(oIdx)}
                  disabled={options.fields.length <= 2} className="flex-shrink-0 text-rose/70 hover:text-rose">
                  <Trash2 size={13} />
                </IconButton>
              )}
            </div>
          );
        })}
        {type === 'truefalse' ? (
          <Badge tone="neutral">True/False options are fixed</Badge>
        ) : (
          <Button size="sm" variant="ghost" type="button" onClick={() => options.append(newOption())}>
            <Plus size={12} /> Add option
          </Button>
        )}
      </div>
    </div>
  );
}
