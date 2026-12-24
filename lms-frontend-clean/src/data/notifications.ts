/**
 * Notifications model.
 *
 * Two flavours:
 *  - `AlertNotification` — the HR alerts feed, *derived* from real employee
 *    progress (at-risk, overdue, completions). Pure + deterministic so it is
 *    identical on server and client.
 *  - `Broadcast` — admin-composed org messages. Seeded here; persisted/created
 *    through the notifications service (localStorage today, HTTP later).
 */

import type { EmployeeSummary } from './employees';

export type AlertType = 'at-risk' | 'overdue' | 'due-soon' | 'completion' | 'milestone' | 'system';

export interface AlertNotification {
  id: string;
  type: AlertType;
  title: string;
  body: string;
  /** Whole hours since the event — drives ordering and the relative label. */
  hoursAgo: number;
  /** Explicit label (e.g. "3d overdue", "Due in 2d"); overrides the relative time. */
  timeLabel?: string;
}

export const ALERT_META: Record<AlertType, { label: string; tone: 'rose' | 'amber' | 'teal' | 'violet' | 'cyan' }> = {
  'at-risk':    { label: 'At risk',     tone: 'rose' },
  overdue:      { label: 'Overdue',     tone: 'rose' },
  'due-soon':   { label: 'Due soon',    tone: 'amber' },
  completion:   { label: 'Completion',  tone: 'teal' },
  milestone:    { label: 'Milestone',   tone: 'violet' },
  system:       { label: 'System',      tone: 'cyan' },
};

/**
 * Read-state for notifications is per-user, kept in localStorage rather than the
 * backend, and shared by every surface that shows notifications (the header bell
 * and the full Notifications page) so marking something read in one place is
 * reflected in the other.
 */
export function notifReadStorageKey(role: string, email?: string | null): string {
  return `lms:notif-read:${email ?? role}`;
}

export function readNotifReadSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

/** Fired after a write so other mounted surfaces (e.g. the header bell) can refresh without a reload. */
export const NOTIF_READ_CHANGED_EVENT = 'lms:notif-read-changed';

export function writeNotifReadSet(key: string, set: Set<string>) {
  try {
    // Keep the list from growing forever: only the most recent ids matter.
    localStorage.setItem(key, JSON.stringify(Array.from(set).slice(-300)));
  } catch { /* private mode / blocked storage: read state just won't persist */ }
  window.dispatchEvent(new CustomEvent(NOTIF_READ_CHANGED_EVENT, { detail: { key } }));
}

/** Written by the bell's "Mark all read": every deadline alert its digest summarises is read too. */
export const markAllMarker = (digestId: string) => `mark-all:${digestId}`;

/**
 * Keeps HR's one read state (H3): the bell's daily digest ("3 employees behind on lessons")
 * summarises the deadline alerts listed on the Notifications page, so it is read exactly
 * when every one of those alerts is read. "Mark all read" in the bell marks them all read.
 * Returns the updated set, or the same set when nothing changed.
 */
export function syncDeadlineReadState(
  read: ReadonlySet<string>,
  alerts: readonly { id: string; type: string }[],
  digestIds: Partial<Record<'overdue' | 'due-soon', string>>,
): Set<string> {
  const next = new Set(read);
  for (const [kind, digestId] of Object.entries(digestIds)) {
    if (!digestId) continue;
    const ofKind = alerts.filter((a) => a.type === kind);
    // Nothing of this kind listed (not loaded yet, or cleared since): leave the bell as it is.
    if (ofKind.length === 0) continue;
    if (next.has(markAllMarker(digestId))) {
      ofKind.forEach((a) => next.add(a.id));
      next.delete(markAllMarker(digestId));
    }
    if (ofKind.every((a) => next.has(a.id))) next.add(digestId);
    else next.delete(digestId);
  }
  const changed = next.size !== read.size || Array.from(next).some((id) => !read.has(id));
  return changed ? next : (read as Set<string>);
}

/** A deadline alert from the backend (overdue / about-to-overdue lesson). */
export interface DeadlineAlert {
  id: string;
  type: 'overdue' | 'due-soon';
  title: string;
  body: string;
  employeeId?: string;
  employeeName?: string;
  courseSlug: string;
  courseTitle: string;
  sectionPosition: number;
  sectionTitle: string;
  /** Days until deadline; negative means that many days overdue. */
  daysUntilDeadline: number;
  /** Overdue lessons in this series, this one included (0 for due-soon). Same count as analytics. */
  overdueInSeries?: number;
}

/**
 * Overdue lessons across these alerts. An alert names only the employee's current lesson,
 * so the total comes from each alert's series count, matching analytics and the roster.
 */
export function overdueLessonCount(alerts: readonly DeadlineAlert[]): number {
  return alerts.reduce((n, a) => n + (a.type === 'overdue' ? Math.max(1, a.overdueInSeries ?? 1) : 0), 0);
}

/** Map a backend deadline alert into the shared notification shape. */
export function deadlineToAlert(a: DeadlineAlert): AlertNotification {
  const d = a.daysUntilDeadline;
  const timeLabel = d < 0 ? `${-d}d overdue` : d === 0 ? 'Due today' : `Due in ${d}d`;
  return { id: a.id, type: a.type, title: a.title, body: a.body, hoursAgo: 0, timeLabel };
}

/** Derive the HR alerts feed from current employee summaries. */
export function buildHrNotifications(summaries: EmployeeSummary[]): AlertNotification[] {
  const out: AlertNotification[] = [];

  summaries.forEach((s, i) => {
    const name = s.employee.fullName;
    const dept = s.employee.department;

    if (s.status === 'at-risk') {
      out.push({
        id: `alert-risk-${s.employee.id}`,
        type: 'at-risk',
        title: `${name} is falling behind`,
        body: `${dept} · ${s.overallPercent}% overall with ${s.totalOverdue} overdue lesson${s.totalOverdue === 1 ? '' : 's'}.`,
        hoursAgo: 2 + i * 3,
      });
      if (s.totalOverdue >= 3) {
        out.push({
          id: `alert-overdue-${s.employee.id}`,
          type: 'overdue',
          title: `${name} has ${s.totalOverdue} overdue lessons`,
          body: `Consider reaching out — deadlines in ${dept} are slipping.`,
          hoursAgo: 5 + i * 4,
        });
      }
    }

    if (s.status === 'completed-all') {
      out.push({
        id: `alert-done-${s.employee.id}`,
        type: 'completion',
        title: `${name} completed all assigned series 🎉`,
        body: `${dept} · finished the full curriculum.`,
        hoursAgo: 8 + i * 6,
      });
    } else if (s.overallPercent >= 70 && s.status === 'on-pace') {
      out.push({
        id: `alert-milestone-${s.employee.id}`,
        type: 'milestone',
        title: `${name} passed ${s.overallPercent}% overall`,
        body: `${dept} · on pace and ahead of the cohort.`,
        hoursAgo: 12 + i * 7,
      });
    }
  });

  // A couple of standing system alerts.
  out.push({
    id: 'alert-system-digest',
    type: 'system',
    title: 'Weekly learning digest is ready',
    body: 'Org-wide completion and risk trends are summarised on the Analytics dashboard.',
    hoursAgo: 20,
  });

  return out.sort((a, b) => a.hoursAgo - b.hoursAgo);
}

// ─── Admin broadcasts ─────────────────────────────────────────────────────────

export type Audience = 'all' | 'employees' | 'hr' | 'admins';

export const AUDIENCE_LABEL: Record<Audience, string> = {
  all: 'Everyone',
  employees: 'All employees',
  hr: 'HR team',
  admins: 'Administrators',
};

export interface Broadcast {
  id: string;
  title: string;
  message: string;
  audience: Audience;
  /** ISO timestamp the message was sent. */
  sentAt: string;
  /** Null/absent for a global broadcast (every company). */
  companyId?: string | null;
  companyName?: string | null;
  sentByName?: string | null;
  /** Active accounts reached (HR / admin views). */
  recipients?: number;
  emailRequested?: boolean;
  emailSent?: number;
  emailFailed?: number;
  /** ISO timestamp of the last edit; null when never edited. */
  editedAt?: string | null;
  editedByName?: string | null;
  /** Withdrawn announcements only show in HR / admin views. */
  withdrawnAt?: string | null;
  withdrawnByName?: string | null;
  /** People who have opened it (HR / admin views). */
  seenCount?: number;
  /** Earlier versions kept (HR / admin views). */
  revisionCount?: number;
  /** When the current user last opened it; null when they haven't. */
  readAt?: string | null;
  /** Whether the current user may edit or withdraw it. */
  canManage?: boolean;
}

/** An earlier version of an announcement, replaced by an edit at {@code replacedAt}. */
export interface BroadcastRevision {
  title: string;
  message: string;
  replacedAt: string;
  replacedByName?: string | null;
}

/** Edited since this reader last opened it: worth pointing out. */
export function updatedSinceRead(b: Pick<Broadcast, 'editedAt' | 'readAt'>): boolean {
  return !!b.editedAt && !!b.readAt && new Date(b.editedAt).getTime() > new Date(b.readAt).getTime();
}

export interface BroadcastInput {
  title: string;
  message: string;
  audience: Audience;
  /** Admin only: target one company; omit for everyone. */
  companyId?: string;
  /** Also email it to everyone it reaches. */
  sendEmail?: boolean;
}

export const SEED_BROADCASTS: Broadcast[] = [
  {
    id: 'bc-seed-1',
    title: 'Q3 leadership cohort kicks off Monday',
    message: 'The Leadership & Management track opens for all managers next week. Please complete the first two lessons before the live session.',
    audience: 'employees',
    sentAt: '2026-06-18T09:00:00.000Z',
  },
  {
    id: 'bc-seed-2',
    title: 'Reminder: finish onboarding by month-end',
    message: 'Anyone still in the Self-Awareness Foundation series should aim to wrap up by June 30 to stay on schedule.',
    audience: 'employees',
    sentAt: '2026-06-15T14:30:00.000Z',
  },
  {
    id: 'bc-seed-3',
    title: 'HR: new at-risk escalation workflow',
    message: 'At-risk employees now surface in your Notifications feed. Please follow up within 48 hours of an alert.',
    audience: 'hr',
    sentAt: '2026-06-10T11:15:00.000Z',
  },
];

/** Human-friendly relative time from a whole-hours-ago count. */
export function relativeFromHours(hoursAgo: number): string {
  if (hoursAgo < 1) return 'just now';
  if (hoursAgo < 24) return `${hoursAgo}h ago`;
  const days = Math.round(hoursAgo / 24);
  return `${days}d ago`;
}

/** Human-friendly relative time from an ISO timestamp. */
export function relativeFromDate(iso: string, now: Date = new Date()): string {
  const diffMs = now.getTime() - new Date(iso).getTime();
  const hours = Math.max(0, Math.round(diffMs / 3_600_000));
  return relativeFromHours(hours);
}
