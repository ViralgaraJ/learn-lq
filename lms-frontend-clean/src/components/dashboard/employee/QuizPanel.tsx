'use client';

import { useState } from 'react';
import { CheckCircle2, ClipboardCheck, RotateCw, XCircle } from 'lucide-react';

import { Badge, Button, Card, ProgressBar } from '@/components/ui';
import type { QuizDef, QuizQuestion } from '@/data/quizzes';
import { ApiError, progressApi } from '@/lib/services';
import { cn } from '@/lib/utils';

interface QuizPanelProps {
  quiz: QuizDef;
  userId: string;
  courseSlug: string;
  /** Already passed previously — show the passed state. */
  passed: boolean;
  /** Called after a passing submission so the parent can unlock the next lesson. */
  onPassed: () => void;
}

/** A multi-answer question gets "(select all)" unless its own text already says so (E6). */
export const needsSelectAllHint = (text: string) => !/select all/i.test(text);

export function QuizPanel({ quiz, userId, courseSlug, passed, onPassed }: QuizPanelProps) {
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [result, setResult] = useState<{ scorePct: number; passed: boolean } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Keep showing a result the employee has just earned, even once the parent marks the quiz passed.
  if (passed && !result) {
    return (
      <Card accent padding="md" className="flex items-center gap-3 pl-6">
        <span className="flex h-9 w-9 items-center justify-center rounded-cin bg-teal/10 text-teal"><CheckCircle2 size={18} /></span>
        <div>
          <div className="font-display text-[15px] font-extrabold text-text">Quiz passed</div>
          <div className="text-[12px] font-semibold text-text3">{quiz.title} — you can continue to the next lesson.</div>
        </div>
      </Card>
    );
  }

  const toggle = (q: QuizQuestion, optId: string) => {
    setAnswers((prev) => {
      const cur = prev[q.id] ?? [];
      if (q.type === 'multi') {
        return { ...prev, [q.id]: cur.includes(optId) ? cur.filter((x) => x !== optId) : [...cur, optId] };
      }
      return { ...prev, [q.id]: [optId] };
    });
  };

  // A client-side guess only — employees never receive the real `correct`
  // flags (they're stripped from the API response so answers can't be
  // inspected ahead of time), so this is never trustworthy on its own. It's
  // sent as an advisory fallback; the real answers below are what the
  // backend actually re-grades against.
  const grade = (): number => {
    let correct = 0;
    for (const q of quiz.questions) {
      const sel = [...(answers[q.id] ?? [])].sort();
      const corr = q.options.filter((o) => o.correct).map((o) => o.id).sort();
      if (sel.length === corr.length && sel.every((v, i) => v === corr[i])) correct++;
    }
    return Math.round((correct / quiz.questions.length) * 100);
  };

  const allAnswered = quiz.questions.every((q) => (answers[q.id]?.length ?? 0) > 0);

  const submit = async () => {
    setSubmitting(true);
    setError(null);
    const scorePct = grade();
    const didPass = scorePct >= quiz.passingScorePct;
    let updated;
    try {
      updated = await progressApi.submitAttempt(userId, courseSlug, quiz.id, scorePct, didPass, answers);
    } catch (e) {
      // Keep the answers so the learner can simply try again.
      setError(e instanceof ApiError && e.message
        ? e.message
        : 'Your answers could not be submitted. Check your connection and try again.');
      setSubmitting(false);
      return;
    }
    // Trust the server's own record of this attempt (it re-grades against the
    // real answer key) over our own guess above. Without a server record there is no
    // score to show: the client can't grade, since it never receives the answer key.
    const serverAttempts = updated.attempts[quiz.id] ?? [];
    const last = serverAttempts[serverAttempts.length - 1];
    setSubmitting(false);
    if (!last) {
      setError('Your answers were sent but no result came back. Refresh the page to see your score.');
      return;
    }
    setResult({ scorePct: last.scorePct, passed: last.passed });
    if (last.passed) onPassed();
  };

  const retry = () => {
    setResult(null);
    setAnswers({});
  };

  // Result view (pass or fail)
  if (result) {
    const ok = result.passed;
    return (
      <Card accent padding="lg" className="space-y-4 pl-6">
        <div className="flex items-center gap-3">
          <span className={cn('flex h-12 w-12 items-center justify-center rounded-cin', ok ? 'bg-teal/10 text-teal' : 'bg-rose/10 text-rose')}>
            {ok ? <CheckCircle2 size={24} /> : <XCircle size={24} />}
          </span>
          <div>
            <div className="font-display text-lg font-extrabold text-text">{ok ? 'Passed!' : 'Not quite'}</div>
            <div className="text-[12.5px] font-semibold text-text2">
              You scored {result.scorePct}% — pass mark is {quiz.passingScorePct}%.
            </div>
          </div>
        </div>
        <ProgressBar value={result.scorePct} />
        {ok ? (
          <p className="text-[13px] font-medium text-text2">You can continue to the next lesson. 🎉</p>
        ) : (
          <Button onClick={retry}><RotateCw size={14} /> Retry quiz</Button>
        )}
      </Card>
    );
  }

  // Quiz-taking view
  return (
    <Card accent padding="lg" className="space-y-5 pl-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-cin bg-violet/10 text-violet"><ClipboardCheck size={18} /></span>
          <div>
            <h3 className="font-display text-[15px] font-extrabold text-text">{quiz.title}</h3>
            <p className="text-[12px] font-semibold text-text3">Pass mark {quiz.passingScorePct}% · you must pass to continue</p>
          </div>
        </div>
        <Badge tone="violet">{quiz.questions.length} questions</Badge>
      </div>

      <ol className="space-y-4">
        {quiz.questions.map((q, idx) => (
          <li key={q.id} className="space-y-2.5">
            <div className="flex gap-2 text-[14px] font-bold text-text">
              <span className="text-text3">{idx + 1}.</span>
              <span>{q.text} {q.type === 'multi' && needsSelectAllHint(q.text) && <span className="text-[11px] font-semibold text-text3">(select all)</span>}</span>
            </div>
            <div className="space-y-2 pl-5">
              {q.options.map((o) => {
                const selected = (answers[q.id] ?? []).includes(o.id);
                return (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggle(q, o.id)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-cin border px-3.5 py-2.5 text-left text-[13.5px] font-semibold transition-all',
                      selected ? 'border-border2 bg-cyan-dim text-cyan shadow-glow' : 'border-border bg-panel text-text2 hover:border-border2',
                    )}
                  >
                    <span className={cn(
                      'flex h-4 w-4 flex-shrink-0 items-center justify-center border',
                      q.type === 'multi' ? 'rounded' : 'rounded-full',
                      selected ? 'border-cyan bg-cyan/30' : 'border-text3',
                    )}>
                      {selected && <span className="h-2 w-2 rounded-full bg-cyan" />}
                    </span>
                    {o.text}
                  </button>
                );
              })}
            </div>
          </li>
        ))}
      </ol>

      {error && (
        <p role="alert" className="rounded-cin border border-rose/30 bg-rose/10 px-3.5 py-2.5 text-[12.5px] font-semibold text-rose">
          {error}
        </p>
      )}
      <Button onClick={submit} loading={submitting} disabled={!allAnswered || submitting} className="w-full sm:w-auto">
        Submit answers
      </Button>
      {!allAnswered && <p className="text-[11.5px] font-semibold text-text3">Answer every question to submit.</p>}
    </Card>
  );
}
