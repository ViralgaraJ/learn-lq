import { http } from './http';

/**
 * Series feedback (FeedbackController). Employees send it once they finish a series and
 * read the replies. Admins see every company's queue, mark items reviewed and reply;
 * HR reads their own company's queue (list + summary) only.
 */

export type FeedbackStatus = 'NEW' | 'REVIEWED' | 'REPLIED';
export type FeedbackSort = 'NEWEST' | 'OLDEST' | 'LOWEST' | 'HIGHEST';

export const FEEDBACK_COMMENT_MIN = 10;
export const FEEDBACK_COMMENT_MAX = 2000;
export const FEEDBACK_REPLY_MAX = 4000;
/** Rows per page in the admin queue. */
export const FEEDBACK_PAGE_SIZE = 20;

export interface FeedbackRatings {
  overall: number;
  content?: number | null;
  presenter?: number | null;
  relevance?: number | null;
  wouldRecommend?: boolean | null;
}

export interface FeedbackSeriesRef { slug: string; title: string; phase: number }

export interface MyFeedback {
  id: string;
  series: FeedbackSeriesRef;
  ratings: FeedbackRatings;
  comment: string;
  status: FeedbackStatus;
  createdAt: string;
  editedAt?: string | null;
  reply?: string | null;
  repliedAt?: string | null;
  repliedByName?: string | null;
  replyUnread: boolean;
  /** False once an admin has replied. */
  editable: boolean;
}

export interface MyFeedbackOverview {
  items: MyFeedback[];
  /** Finished series the employee hasn't reviewed yet. */
  awaiting: FeedbackSeriesRef[];
  unreadReplies: number;
}

export interface SeriesFeedbackState {
  seriesSlug: string;
  eligible: boolean;
  completedLessons: number;
  totalLessons: number;
  feedback?: MyFeedback | null;
}

export interface FeedbackInput {
  rating: number;
  contentRating?: number | null;
  presenterRating?: number | null;
  relevanceRating?: number | null;
  wouldRecommend?: boolean | null;
  comment: string;
}

export interface AdminFeedback {
  id: string;
  series: FeedbackSeriesRef;
  employee: {
    id: string; name: string; email: string; avatarUrl?: string | null;
    companyId: string; companyName: string; department?: string | null;
  };
  ratings: FeedbackRatings;
  comment: string;
  status: FeedbackStatus;
  createdAt: string;
  editedAt?: string | null;
  reviewedAt?: string | null;
  reviewedByName?: string | null;
  reply?: string | null;
  repliedAt?: string | null;
  repliedByName?: string | null;
  /** When the employee opened the reply; missing while unread. */
  replySeenAt?: string | null;
}

export interface FeedbackPage { items: AdminFeedback[]; page: number; size: number; total: number }

export interface FeedbackSeriesStat {
  slug: string; title: string; phase: number; count: number; averageRating?: number | null; newCount: number;
}

export interface FeedbackSummary {
  total: number;
  newCount: number;
  reviewedCount: number;
  repliedCount: number;
  averageRating?: number | null;
  recommendPercent?: number | null;
  /** Count per overall rating: index 0 = 1 star … index 4 = 5 stars. */
  distribution: number[];
  series: FeedbackSeriesStat[];
}

export interface FeedbackQuery {
  status?: FeedbackStatus;
  series?: string;
  companyId?: string;
  rating?: number;
  q?: string;
  sort?: FeedbackSort;
  page?: number;
  size?: number;
}

export function feedbackQueryString(query: FeedbackQuery): string {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
  });
  const s = params.toString();
  return s ? `?${s}` : '';
}

/** Fired after something changes the sidebar's feedback badge (read replies, reviewed feedback). */
export const FEEDBACK_BADGE_EVENT = 'lms:feedback-badge';
export function refreshFeedbackBadge() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(FEEDBACK_BADGE_EVENT));
}

const seriesPath = (slug: string) => `/feedback/series/${encodeURIComponent(slug)}`;

export const feedbackApi = {
  // Employee
  mine: () => http<MyFeedbackOverview>('/feedback/mine'),
  unreadCount: async () => (await http<{ count: number }>('/feedback/mine/unread')).count,
  markRepliesSeen: () => http<{ updated: number }>('/feedback/mine/seen', { method: 'POST' }),
  state: (slug: string) => http<SeriesFeedbackState>(seriesPath(slug)),
  submit: (slug: string, input: FeedbackInput) =>
    http<MyFeedback>(seriesPath(slug), { method: 'PUT', body: JSON.stringify(input) }),

  // Admin (list + summary also HR, scoped to their company by the server)
  list: (query: FeedbackQuery) => http<FeedbackPage>(`/feedback${feedbackQueryString(query)}`),
  summary: () => http<FeedbackSummary>('/feedback/summary'),
  newCount: async () => (await http<{ count: number }>('/feedback/new-count')).count,
  markReviewed: (id: string) => http<AdminFeedback>(`/feedback/${id}/review`, { method: 'POST' }),
  markNew: (id: string) => http<AdminFeedback>(`/feedback/${id}/unreview`, { method: 'POST' }),
  reply: (id: string, message: string) =>
    http<AdminFeedback>(`/feedback/${id}/reply`, { method: 'PUT', body: JSON.stringify({ message }) }),
};
