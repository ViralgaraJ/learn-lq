'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Lock, MessageSquareHeart, Pencil } from 'lucide-react';

import { Button, Card, ProgressBar } from '@/components/ui';
import { feedbackApi, refreshFeedbackBadge, type MyFeedback, type SeriesFeedbackState } from '@/lib/services';
import { FeedbackForm } from './FeedbackForm';
import { FeedbackThread } from './FeedbackThread';

/**
 * Feedback on the series page: a locked hint until every lesson is finished, then the
 * form, then what the employee sent and the admin's reply. `completedLessons` makes it
 * re-check when the last lesson is finished on this page.
 */
export function SeriesFeedbackCard({ seriesSlug, seriesTitle, completedLessons }: {
  seriesSlug: string;
  seriesTitle: string;
  completedLessons: number;
}) {
  const [state, setState] = useState<SeriesFeedbackState | null>(null);
  const [editing, setEditing] = useState(false);
  const [justSent, setJustSent] = useState(false);

  useEffect(() => {
    let active = true;
    feedbackApi.state(seriesSlug).then((s) => { if (active) setState(s); }).catch(() => {});
    return () => { active = false; };
  }, [seriesSlug, completedLessons]);

  // Arriving from "Rate it" (#series-feedback): scroll to the card once it has loaded.
  const loaded = state !== null;
  useEffect(() => {
    if (loaded && window.location.hash === '#series-feedback') {
      document.getElementById('series-feedback')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [loaded]);

  // Showing an unread reply here counts as reading it.
  const unread = state?.feedback?.replyUnread;
  useEffect(() => {
    if (unread) feedbackApi.markRepliesSeen().then(refreshFeedbackBadge).catch(() => {});
  }, [unread]);

  if (!state) return null;

  const saved = (f: MyFeedback) => {
    setState({ ...state, feedback: f });
    setEditing(false);
    setJustSent(true);
  };

  if (!state.eligible) {
    const pct = state.totalLessons ? Math.round((state.completedLessons / state.totalLessons) * 100) : 0;
    return (
      <Card padding="md" className="flex items-start gap-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-cin border border-border bg-cyan-dimmer text-text3">
          <Lock size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[15px] font-extrabold text-text">Series feedback</h2>
          <p className="mt-0.5 text-[12.5px] font-medium text-text3">
            Finish all {state.totalLessons} lessons to share what you thought of this series.
          </p>
          <div className="mt-3 flex items-center gap-3">
            <ProgressBar value={pct} className="flex-1" />
            <span className="text-[12px] font-bold tabular-nums text-text2">{state.completedLessons}/{state.totalLessons}</span>
          </div>
        </div>
      </Card>
    );
  }

  const feedback = state.feedback;
  return (
    <Card padding="lg" glow={!feedback} className="space-y-5" id="series-feedback">
      <div className="flex items-start gap-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-cin border border-gold/30 bg-gold/10 text-gold">
          <MessageSquareHeart size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[17px] font-extrabold tracking-tight text-text">
            {feedback && !editing ? 'Your feedback' : 'How was this series?'}
          </h2>
          <p className="mt-0.5 text-[12.5px] font-medium text-text3">
            {feedback && !editing
              ? `On ${seriesTitle}`
              : `You finished ${seriesTitle}. Your feedback helps us make it better for everyone.`}
          </p>
        </div>
        {feedback?.editable && !editing && (
          <Button size="sm" variant="secondary" onClick={() => { setEditing(true); setJustSent(false); }}>
            <Pencil size={13} /> Edit
          </Button>
        )}
      </div>

      {justSent && !editing && (
        <div role="status" className="flex items-center gap-2.5 rounded-cin border border-teal/30 bg-teal/10 px-4 py-2.5 text-[13px] font-semibold text-teal">
          <CheckCircle2 size={15} className="shrink-0" /> Thank you! Your feedback was sent.
        </div>
      )}

      {!feedback || editing ? (
        <FeedbackForm
          seriesSlug={seriesSlug}
          initial={feedback}
          onSaved={saved}
          onCancel={feedback ? () => setEditing(false) : undefined}
        />
      ) : (
        <>
          <FeedbackThread feedback={feedback} />
          <Link href="/dashboard/employee/feedback" className="inline-block text-[12.5px] font-bold text-cyan hover:underline">
            See all your feedback →
          </Link>
        </>
      )}
    </Card>
  );
}
