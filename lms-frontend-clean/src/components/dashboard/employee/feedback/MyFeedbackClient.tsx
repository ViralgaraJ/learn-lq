'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, MessageSquareHeart, MessageSquareText, Pencil, Sparkles } from 'lucide-react';

import { Badge, Button, Card, EmptyState, PageHeader } from '@/components/ui';
import { feedbackApi, refreshFeedbackBadge, type MyFeedback, type MyFeedbackOverview } from '@/lib/services';
import { FeedbackForm } from './FeedbackForm';
import { FeedbackThread } from './FeedbackThread';

/** Everything the employee has sent, the admin's replies, and finished series still to review. */
export function MyFeedbackClient() {
  const [data, setData] = useState<MyFeedbackOverview | null>(null);
  const [error, setError] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(false);
    feedbackApi.mine().then(setData).catch(() => setError(true));
  }, []);

  useEffect(load, [load]);

  // Opening this page reads every reply; the sidebar badge clears.
  const unread = data?.unreadReplies ?? 0;
  useEffect(() => {
    if (unread > 0) feedbackApi.markRepliesSeen().then(refreshFeedbackBadge).catch(() => {});
  }, [unread]);

  const saved = (f: MyFeedback) => {
    setData((d) => d && { ...d, items: d.items.map((x) => (x.id === f.id ? f : x)) });
    setEditingId(null);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-1">
      <PageHeader
        title="My Feedback"
        subtitle="What you've told us about the series you finished, and our replies."
      />

      {error && (
        <Card padding="md" className="flex items-center justify-between gap-3">
          <p className="text-[13px] font-semibold text-rose">Couldn&apos;t load your feedback.</p>
          <Button size="sm" variant="secondary" onClick={load}>Try again</Button>
        </Card>
      )}

      {!data && !error && (
        <div className="space-y-4" aria-busy="true">
          {[0, 1].map((i) => <div key={i} className="h-40 animate-pulse rounded-cin-xl border border-border bg-cyan-dimmer" />)}
        </div>
      )}

      {data && data.awaiting.length > 0 && (
        <Card padding="md" glow className="space-y-3">
          <div className="flex items-center gap-2.5">
            <Sparkles size={16} className="text-gold" />
            <h2 className="font-display text-[15px] font-extrabold text-text">Waiting for your feedback</h2>
            <Badge tone="amber">{data.awaiting.length}</Badge>
          </div>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {data.awaiting.map((s) => (
              <li key={s.slug}>
                <Link
                  href={`/dashboard/employee/series/${s.slug}#series-feedback`}
                  className="group flex items-center gap-3 rounded-cin border border-border px-3.5 py-3 transition-colors hover:border-gold/40 hover:bg-gold/[0.05]"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-cin bg-gold/10 text-gold"><MessageSquareHeart size={16} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-bold text-text">{s.title}</span>
                    <span className="block text-[11.5px] font-semibold text-text3">Phase {s.phase} · Finished</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[12px] font-bold text-gold">
                    Rate it <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {data && data.items.length === 0 && (
        <EmptyState
          icon={MessageSquareText}
          title="No feedback yet"
          detail={data.awaiting.length > 0
            ? 'Rate a series you finished above. We read every response.'
            : 'When you finish every lesson in a series, you can tell us what you thought of it here.'}
          action={<Link href="/dashboard/employee/series" className="text-[13px] font-bold text-cyan hover:underline">Go to my series</Link>}
        />
      )}

      {data?.items.map((f) => (
        <Card key={f.id} padding="lg" className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-text3">Phase {f.series.phase}</p>
              <Link href={`/dashboard/employee/series/${f.series.slug}`} className="font-display text-[17px] font-extrabold tracking-tight text-text hover:text-cyan">
                {f.series.title}
              </Link>
            </div>
            {f.editable && editingId !== f.id && (
              <Button size="sm" variant="secondary" onClick={() => setEditingId(f.id)}>
                <Pencil size={13} /> Edit
              </Button>
            )}
          </div>
          {editingId === f.id ? (
            <FeedbackForm seriesSlug={f.series.slug} initial={f} onSaved={saved} onCancel={() => setEditingId(null)} />
          ) : (
            <FeedbackThread feedback={f} />
          )}
        </Card>
      ))}
    </div>
  );
}
