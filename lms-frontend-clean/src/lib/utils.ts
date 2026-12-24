import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Parses an ISO date or date-time. A plain date ("2025-09-15", e.g. a join date) is a
 * calendar day, not a moment: read it as local midnight so it never shows as the
 * previous day in timezones behind UTC.
 */
export function parseDate(value: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(value);
}

/** A YYYY-MM-DD calendar date moved by whole days (no timezone involved). */
export function addDaysToDate(value: string, days: number): string {
  const d = parseDate(value);
  d.setDate(d.getDate() + days);
  return localDateString(d);
}

/** Today (or the given moment) as YYYY-MM-DD in the viewer's own timezone. */
export function localDateString(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatDate(dateString: string, options?: Intl.DateTimeFormatOptions) {
  return parseDate(dateString).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    ...options,
  });
}

/**
 * A moment with its time, in the one format used everywhere (A10): "Oct 28, 2026, 6:50 PM".
 * Never the browser's locale default, which shows "28/10/2026" next to "Oct 28, 2026".
 */
export function formatDateTime(dateString: string, options?: Intl.DateTimeFormatOptions) {
  return parseDate(dateString).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    ...options,
  });
}

export function formatRelativeTime(dateString: string): string {
  const now = new Date();
  const date = new Date(dateString);
  const diff = now.getTime() - date.getTime();
  const seconds = Math.floor(diff / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (seconds < 60) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 7) return `${days}d ago`;
  return formatDate(dateString);
}

export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function getProgressColor(pct: number): string {
  if (pct >= 80) return 'bg-accent';
  if (pct >= 50) return 'bg-accent-light';
  if (pct >= 25) return 'bg-amber2-light';
  return 'bg-danger';
}

export function truncate(str: string, maxLength: number): string {
  if (str.length <= maxLength) return str;
  return `${str.slice(0, maxLength)}…`;
}

/** Lowercase, hyphenated URL-safe id from free text (e.g. a title or name). */
export function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/**
 * One quoted CSV cell. Text starting with = + - @ (or tab / carriage return) gets a
 * leading apostrophe, so Excel and Sheets show it as text instead of running it as a
 * formula (CSV injection). Numbers are written as they are; null/undefined as empty.
 */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '""';
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
