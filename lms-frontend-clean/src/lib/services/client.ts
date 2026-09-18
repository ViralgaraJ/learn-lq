/**
 * Adapter selector. All data now flows through the Spring Boot backend via the
 * same-origin BFF proxy at `/api/backend/*` (see src/app/api/backend/[...path]).
 * The proxy injects the backend JWT server-side, so the browser only ever talks
 * to its own origin. There is no localStorage fallback — the app is backed by
 * the real API end to end.
 */
export const API_BASE = '/api/backend';
export const USE_HTTP = true;
