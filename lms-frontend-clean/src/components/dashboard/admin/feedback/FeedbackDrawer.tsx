'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCheck, Eye, EyeOff, Mail, MailOpen, Pencil, Send } from 'lucide-react';

import { Avatar, Badge, Button, Drawer, Textarea } from '@/components/ui';
import { FeedbackRatings } from '@/components/dashboard/shared/FeedbackRatings';
import { ApiError, FEEDBACK_REPLY_MAX, feedbackApi, type AdminFeedback } from '@/lib/services';
import { formatDate, formatDateTime, formatRelativeTime } from '@/lib/utils';
import { ADMIN_STATUS } from './status';

/**
 * One feedback: what the employee said, who they are, and the reply composer.
 * `readOnly` (HR) shows the feedback and any reply, without marking or replying.
 */
export function FeedbackDrawer({ feedback, onClose, onUpdated, readOnly = false, seriesBasePath = '/dashboard/admin/series' }: {
  feedback: AdminFeedback | null;
  onClose: () => void;
  onUpdated: (f: AdminFeedback) => void;
  readOnly?: boolean;
  seriesBasePath?: string;
}) {
  const [draft, setDraft] = useState(feedback?.reply ?? '');
  const [composing, setComposing] = useState(!readOnly && !feedback?.reply);
  const [busy, setBusy] = useState<'reply' | 'status' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  if (!feedback) return <Drawer open={false} onClose={onClose} title="" children={null} />;

  const firstName = feedback.employee.name.split(/\s+/)[0];
  const status = ADMIN_STATUS[feedback.status];
  const editingReply = !!feedback.reply;
  const trimmed = draft.trim();

  const run = async (kind: 'reply' | 'status', action: () => Promise<AdminFeedback>, done?: string) => {
    setBusy(kind);
    setError(null);
    setSent(null);
    try {
      onUpdated(await action());
      if (done) setSent(done);
      return true;
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : 'Something went wrong. Please try again.');
      return false;
    } finally {
      setBusy(null);
    }
  };

  const sendReply = async () => {
    if (!trimmed) return;
    const ok = await run('reply', () => feedbackApi.reply(feedback.id, trimmed),
      editingReply ? 'Reply updated.' : `Reply sent. ${firstName} has been emailed.`);
    if (ok) setComposing(false);
  };

  return (
    <Drawer
      open
      onClose={onClose}
      leading={<Avatar name={feedback.employee.name} src={feedback.employee.avatarUrl} size="lg" />}
      title={feedback.employee.name}
      subtitle={`${feedback.employee.companyName}${feedback.employee.department ? ` · ${feedback.employee.department}` : ''}`}
      footer={
        <div className="flex gap-2.5">
          {!readOnly && feedback.status === 'REVIEWED' && (
            <Button variant="secondary" className="w-full" loading={busy === 'status'} disabled={!!busy}
              onClick={() => run('status', () => feedbackApi.markNew(feedback.id))}>
              <EyeOff size={14} /> Mark as new
            </Button>
          )}
          {!readOnly && feedback.status === 'NEW' && (
            <Button variant="secondary" className="w-full" loading={busy === 'status'} disabled={!!busy}
              onClick={() => run('status', () => feedbackApi.markReviewed(feedback.id))}>
              <Eye size={14} /> Mark as read
            </Button>
          )}
          <Button variant="ghost" className="w-full" onClick={onClose}>Close</Button>
        </div>
      }
    >
      <div className="space-y-6">
        <section className="flex flex-wrap items-center gap-2 text-[12px] font-semibold text-text3">
          <Badge tone={status.tone} dot={feedback.status === 'NEW'}>{status.label}</Badge>
          <span title={formatDateTime(feedback.createdAt)}>Sent {formatDate(feedback.createdAt)}</span>
          {feedback.editedAt && <span>· Edited {formatRelativeTime(feedback.editedAt)}</span>}
          {feedback.reviewedByName && feedback.reviewedAt && (
            <span>· Read by {feedback.reviewedByName} {formatRelativeTime(feedback.reviewedAt)}</span>
          )}
        </section>

        <section className="rounded-cin-lg border border-border bg-cyan-dimmer px-4 py-3">
          <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-text3">Series · Phase {feedback.series.phase}</p>
          <Link href={`${seriesBasePath}/${feedback.series.slug}`} className="text-[14px] font-bold text-text hover:text-cyan">
            {feedback.series.title}
          </Link>
          <a href={`mailto:${feedback.employee.email}`} className="mt-1 flex items-center gap-1.5 text-[12px] font-semibold text-text3 hover:text-cyan">
            <Mail size={12} /> {feedback.employee.email}
          </a>
        </section>

        <section className="space-y-3">
          <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-text2">Feedback</h3>
          <FeedbackRatings ratings={feedback.ratings} />
          <blockquote className="whitespace-pre-line rounded-cin-lg border border-border px-4 py-3 text-[13.5px] font-medium leading-relaxed text-text">
            {feedback.comment}
          </blockquote>
        </section>

        <section className="space-y-3">
          <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-text2">Reply</h3>

          {sent && (
            <p role="status" className="flex items-center gap-2 rounded-cin border border-teal/30 bg-teal/10 px-3.5 py-2.5 text-[12.5px] font-semibold text-teal">
              <CheckCheck size={14} className="shrink-0" /> {sent}
            </p>
          )}
          {error && (
            <p role="alert" className="flex gap-2 rounded-cin border border-rose/30 bg-rose/10 px-3.5 py-2.5 text-[12.5px] font-semibold text-rose">
              <AlertCircle size={14} className="mt-0.5 shrink-0" /> {error}
            </p>
          )}

          {feedback.reply && !composing && (
            <div className="rounded-cin-lg border border-gold/30 bg-gold/[0.07] p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[12.5px] font-bold text-text">
                  {feedback.repliedByName ?? 'Admin'}
                  {feedback.repliedAt && <span className="font-semibold text-text3"> · {formatRelativeTime(feedback.repliedAt)}</span>}
                </span>
                <span className="inline-flex items-center gap-1 text-[11.5px] font-bold text-text3">
                  {feedback.replySeenAt
                    ? <><MailOpen size={12} className="text-teal" /> Seen by {firstName} {formatRelativeTime(feedback.replySeenAt)}</>
                    : <><Mail size={12} /> Not seen yet</>}
                </span>
              </div>
              <p className="whitespace-pre-line text-[13.5px] font-medium leading-relaxed text-text">{feedback.reply}</p>
              {!readOnly && (
                <Button size="sm" variant="ghost" className="mt-2 -ml-2" onClick={() => { setDraft(feedback.reply ?? ''); setComposing(true); setSent(null); }}>
                  <Pencil size={13} /> Edit reply
                </Button>
              )}
            </div>
          )}

          {readOnly && !feedback.reply && (
            <p className="rounded-cin-lg border border-dashed border-border px-4 py-3 text-[12.5px] font-medium text-text3">
              No reply yet. Only admins can reply to feedback.
            </p>
          )}

          {composing && (
            <div className="space-y-2">
              <Textarea
                rows={5}
                value={draft}
                maxLength={FEEDBACK_REPLY_MAX}
                onChange={(e) => setDraft(e.target.value)}
                disabled={busy === 'reply'}
                placeholder={`Write a reply to ${firstName}…`}
                aria-label="Reply"
              />
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11.5px] font-medium text-text3">
                  {editingReply
                    ? `${firstName} will see the updated reply in My Feedback (no new email).`
                    : `${firstName} sees it in My Feedback and gets an email.`}
                  <span className="ml-1.5 tabular-nums">{draft.length}/{FEEDBACK_REPLY_MAX}</span>
                </p>
                <div className="flex shrink-0 gap-2">
                  {editingReply && (
                    <Button size="sm" variant="ghost" disabled={busy === 'reply'} onClick={() => { setComposing(false); setDraft(feedback.reply ?? ''); }}>
                      Cancel
                    </Button>
                  )}
                  <Button size="sm" loading={busy === 'reply'} disabled={!trimmed || !!busy || trimmed === feedback.reply} onClick={sendReply}>
                    {busy !== 'reply' && <Send size={13} />}
                    {editingReply ? 'Update reply' : 'Send reply'}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </Drawer>
  );
}
