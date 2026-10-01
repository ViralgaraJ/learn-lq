import { execFileSync } from 'node:child_process';

/**
 * Direct access to the e2e stack's containers (docker-compose.e2e.yml), for test set-up a
 * user can't do from the browser: reading invite links from the backend log and
 * adjusting rows in the database. Only ever point these at a throwaway stack.
 */
const DB = process.env.E2E_DB_CONTAINER ?? 'lms-e2e-db-1';
const BACKEND = process.env.E2E_BACKEND_CONTAINER ?? 'lms-e2e-backend-1';

/** Runs SQL in the e2e database and returns the rows as tab-separated text. */
export function sql(query: string): string {
  return execFileSync('docker', ['exec', '-i', DB, 'psql', '-U', 'postgres', '-d', 'lms', '-tA', '-F', '\t', '-v', 'ON_ERROR_STOP=1'], {
    input: query,
    encoding: 'utf8',
  }).trim();
}

/**
 * The newest one-time link (invite / password reset / email change) the backend logged
 * for an address. Needs MAIL_MODE=sandbox, which the e2e stack sets.
 */
export function latestLink(email: string, path: 'accept-invite' | 'reset-password' | 'confirm-email-change'): string {
  const logs = execFileSync('docker', ['logs', BACKEND], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  const escaped = email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`email to ${escaped}\\. Link: (\\S*/auth/${path}\\?token=[^\\s]+)`, 'gi');
  let last: string | null = null;
  for (let m = re.exec(logs); m; m = re.exec(logs)) last = m[1];
  if (!last) throw new Error(`no ${path} link logged for ${email}`);
  return last;
}

/** The token from a logged one-time link. */
export function tokenOf(link: string): string {
  return new URL(link).searchParams.get('token')!;
}
