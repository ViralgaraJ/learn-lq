'use client';

import { useState } from 'react';
import { AlertCircle, Lock, Send, ThumbsDown, ThumbsUp } from 'lucide-react';

import { Button, Textarea } from '@/components/ui';
import { StarInput } from '@/components/dashboard/shared/StarRating';
import { ASPECTS } from '@/components/dashboard/shared/FeedbackRatings';
import {
  ApiError, FEEDBACK_COMMENT_MAX, FEEDBACK_COMMENT_MIN, feedbackApi,
  type FeedbackInput, type MyFeedback,
} from '@/lib/services';
import { cn } from '@/lib/utils';

/** Send feedback on a finished series, or change it (until an admin replies). */
export function FeedbackForm({ seriesSlug, initial, onSaved, onCancel }: {
  seriesSlug: string;
  initial?: MyFeedback | null;
  onSaved: (saved: MyFeedback) => void;
  onCancel?: () => void;
}) {
  const [rating, setRating] = useState<number | null>(initial?.ratings.overall ?? null);
  const [aspects, setAspects] = useState<Record<string, number | null>>({
    content: initial?.ratings.content ?? null,
    presenter: initial?.ratings.presenter ?? null,
    relevance: initial?.ratings.relevance ?? null,
  });
  const [recommend, setRecommend] = useState<boolean | null>(initial?.ratings.wouldRecommend ?? null);
  const [comment, setComment] = useState(initial?.comment ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  const trimmed = comment.trim();
  const ratingError = touched && rating === null ? 'Choose an overall rating.' : undefined;
  const commentError = touched && trimmed.length < FEEDBACK_COMMENT_MIN
    ? `Please write at least ${FEEDBACK_COMMENT_MIN} characters.` : undefined;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (rating === null || trimmed.length < FEEDBACK_COMMENT_MIN) return;
    const input: FeedbackInput = {
      rating,
      contentRating: aspects.content,
      presenterRating: aspects.presenter,
      relevanceRating: aspects.relevance,
      wouldRecommend: recommend,
      comment: trimmed,
    };
    setSaving(true);
    setError(null);
    try {
      onSaved(await feedbackApi.submit(seriesSlug, input));
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not send your feedback. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <div>
        <p className="mb-2 text-[12px] font-extrabold uppercase tracking-wider text-text2">Overall rating <span className="text-rose">*</span></p>
        <StarInput label="Overall rating" value={rating} onChange={setRating} error={ratingError} disabled={saving} />
      </div>

      <div className="rounded-cin-lg border border-border bg-cyan-dimmer p-4">
        <p className="mb-3 text-[12px] font-extrabold uppercase tracking-wider text-text2">
          More detail <span className="font-bold normal-case tracking-normal text-text3">(optional)</span>
        </p>
        <div className="space-y-3">
          {ASPECTS.map((a) => (
            <div key={a.key} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-[13px] font-semibold text-text2">{a.label}</span>
              <StarInput
                label={a.label}
                size={19}
                optional
                value={aspects[a.key]}
                onChange={(v) => setAspects((prev) => ({ ...prev, [a.key]: v }))}
                disabled={saving}
              />
            </div>
          ))}
          <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
            <span id={`recommend-${seriesSlug}`} className="text-[13px] font-semibold text-text2">Would you recommend it to a colleague?</span>
            <div role="radiogroup" aria-labelledby={`recommend-${seriesSlug}`} className="flex gap-2">
              {([[true, 'Yes', ThumbsUp], [false, 'No', ThumbsDown]] as const).map(([v, label, Icon]) => (
                <button
                  key={label}
                  type="button"
                  role="radio"
                  aria-checked={recommend === v}
                  disabled={saving}
                  onClick={() => setRecommend(recommend === v ? null : v)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[12.5px] font-bold transition-colors',
                    recommend === v
                      ? v ? 'border-teal/40 bg-teal/15 text-teal' : 'border-rose/40 bg-rose/15 text-rose'
                      : 'border-border text-text3 hover:border-border2 hover:text-text2',
                  )}
                >
                  <Icon size={13} /> {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div>
        <label htmlFor={`feedback-${seriesSlug}`} className="mb-2 block text-[12px] font-extrabold uppercase tracking-wider text-text2">
          Your feedback <span className="text-rose">*</span>
        </label>
        <Textarea
          id={`feedback-${seriesSlug}`}
          rows={5}
          maxLength={FEEDBACK_COMMENT_MAX}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          invalid={!!commentError}
          disabled={saving}
          placeholder="What worked well? What could be better? Anything you'd add to this series?"
        />
        <div className="mt-1.5 flex items-center justify-between gap-3">
          <p className="text-[12px] font-bold text-rose">{commentError}</p>
          <p className="text-[11.5px] font-semibold tabular-nums text-text3">{comment.length} / {FEEDBACK_COMMENT_MAX}</p>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex gap-2.5 rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">
          <AlertCircle size={15} className="mt-0.5 shrink-0" />{error}
        </div>
      )}

      <div className="flex flex-col-reverse items-stretch justify-between gap-3 sm:flex-row sm:items-center">
        <p className="flex items-center gap-1.5 text-[12px] font-medium text-text3">
          <Lock size={12} className="shrink-0" /> Only the Spaize Trans admin team reads your feedback.
        </p>
        <div className="flex gap-2">
          {onCancel && <Button type="button" variant="ghost" onClick={onCancel} disabled={saving}>Cancel</Button>}
          <Button type="submit" loading={saving} disabled={saving}>
            {!saving && <Send size={14} />}
            {initial ? 'Save changes' : 'Send feedback'}
          </Button>
        </div>
      </div>
    </form>
  );
}
