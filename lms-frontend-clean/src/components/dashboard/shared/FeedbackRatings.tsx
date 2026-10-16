import { ThumbsDown, ThumbsUp } from 'lucide-react';

import type { FeedbackRatings as Ratings } from '@/lib/services';
import { cn } from '@/lib/utils';
import { Stars } from './StarRating';

export const ASPECTS = [
  { key: 'content', label: 'Content quality' },
  { key: 'presenter', label: 'Presenter' },
  { key: 'relevance', label: 'Relevance to my work' },
] as const;

/** Overall stars, the optional aspect ratings and the recommendation, as sent. */
export function FeedbackRatings({ ratings, className }: { ratings: Ratings; className?: string }) {
  const aspects = ASPECTS.filter((a) => ratings[a.key] != null);
  return (
    <div className={cn('space-y-3', className)}>
      <div className="flex flex-wrap items-center gap-3">
        <Stars value={ratings.overall} size={18} />
        <span className="font-display text-[15px] font-extrabold text-text">{ratings.overall}.0</span>
        <span className="text-[12px] font-bold text-text3">overall</span>
        {ratings.wouldRecommend != null && (
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-bold',
              ratings.wouldRecommend ? 'border-teal/30 bg-teal/10 text-teal' : 'border-rose/30 bg-rose/10 text-rose',
            )}
          >
            {ratings.wouldRecommend ? <ThumbsUp size={12} /> : <ThumbsDown size={12} />}
            {ratings.wouldRecommend ? 'Would recommend' : 'Would not recommend'}
          </span>
        )}
      </div>
      {aspects.length > 0 && (
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {aspects.map((a) => (
            <div key={a.key} className="rounded-cin border border-border bg-cyan-dimmer px-3 py-2">
              <dt className="text-[10.5px] font-extrabold uppercase tracking-wider text-text3">{a.label}</dt>
              <dd className="mt-1"><Stars value={ratings[a.key] as number} size={13} /></dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
