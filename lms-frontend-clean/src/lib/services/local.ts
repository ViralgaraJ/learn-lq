/**
 * SSR-safe localStorage helpers shared by the local service adapters.
 * Mutations dispatch `lms-storage-update` so client hooks can re-read.
 */

export const STORAGE_EVENT = 'lms-storage-update';

export function readJSON<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch (e) {
    console.error(`[services] read ${key} failed`, e);
    return fallback;
  }
}

export function writeJSON<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new Event(STORAGE_EVENT));
  } catch (e) {
    console.error(`[services] write ${key} failed`, e);
  }
}

/** Stable-ish unique id; only ever called client-side from create handlers. */
export function genId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${rand}`;
}
