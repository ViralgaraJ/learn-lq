/**
 * The platform's own time zone, the same one the backend's daily jobs use
 * (app.notifications.timezone). Greetings and "today" are worked out here instead of in
 * whatever zone the code happens to run in: a server component runs in UTC, so at 1:51 PM
 * in Sri Lanka it said "Good morning" (H1). Server and browser get the same answer, so the
 * page hydrates without a mismatch.
 */
export const BUSINESS_TIME_ZONE = 'Asia/Colombo';

/** The hour (0–23) at {@code now} in the platform's time zone. */
export function businessHour(now: Date = new Date(), timeZone: string = BUSINESS_TIME_ZONE): number {
  const h = new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(now);
  return Number(h) % 24;
}

export function greeting(now: Date = new Date(), timeZone: string = BUSINESS_TIME_ZONE): string {
  const h = businessHour(now, timeZone);
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/** "Thursday, December 24, 2026" for {@code now} in the platform's time zone. */
export function businessDateLabel(now: Date = new Date(), timeZone: string = BUSINESS_TIME_ZONE): string {
  return now.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone });
}
