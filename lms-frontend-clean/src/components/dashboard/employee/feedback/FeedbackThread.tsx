import { CheckCheck, Clock, Eye, MessageSquareReply } from 'lucide-react';

import { Badge, type BadgeTone } from '@/components/ui';
import { FeedbackRatings } from '@/components/dashboard/shared/FeedbackRatings';
import type { FeedbackStatus, MyFeedback } from '@/lib/services';
import { formatDate, formatRelativeTime } from '@/lib/utils';

/** How the employee sees where their feedback is. */
export const MY_STATUS: Record<FeedbackStatus, { label: string; tone: BadgeTone; icon: typeof Clock }> = {
  NEW: { label: 'Sent', tone: 'cyan', icon: Clock },
  REVIEWED: { label: 'Read by the team', tone: 'violet', icon: Eye },
  REPLIED: { label: 'Replied', tone: 'teal', icon: CheckCheck },
};

/** The employee's feedback as sent, and the admin's reply under it. */
export function FeedbackThread({ feedback }: { feedback: MyFeedback }) {
  const status = MY_STATUS[feedback.status];
  const StatusIcon = status.icon;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-[12px] font-semibold text-text3">
        <Badge tone={status.tone}><StatusIcon size={11} /> {status.label}</Badge>
        <span>Sent {formatDate(feedback.createdAt)}</span>
        {feedback.editedAt && <span>· Edited {formatRelativeTime(feedback.editedAt)}</span>}
      </div>

      <FeedbackRatings ratings={feedback.ratings} />

      <blockquote className="whitespace-pre-line rounded-cin-lg border border-border bg-cyan-dimmer px-4 py-3 text-[13.5px] font-medium leading-relaxed text-text2">
        {feedback.comment}
      </blockquote>

      {feedback.reply ? (
        <div className="rounded-cin-lg border border-gold/30 bg-gold/[0.07] p-4">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gold/15 text-gold"><MessageSquareReply size={14} /></span>
            <span className="text-[13px] font-extrabold text-text">Reply from {feedback.repliedByName ?? 'the Spaize Trans team'}</span>
            {feedback.repliedAt && <span className="text-[12px] font-semibold text-text3">· {formatRelativeTime(feedback.repliedAt)}</span>}
            {feedback.replyUnread && <Badge tone="amber" dot>New</Badge>}
          </div>
          <p className="whitespace-pre-line pl-9 text-[13.5px] font-medium leading-relaxed text-text">{feedback.reply}</p>
        </div>
      ) : (
        <p className="flex items-center gap-2 text-[12.5px] font-medium text-text3">
          <Clock size={13} className="shrink-0" />
          {feedback.status === 'REVIEWED'
            ? 'The team has read your feedback. Any reply will show here, and we’ll email you.'
            : 'Thanks! The team will read it soon. Any reply will show here, and we’ll email you.'}
        </p>
      )}
    </div>
  );
}
