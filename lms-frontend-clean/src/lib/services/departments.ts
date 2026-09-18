import { EMPLOYEES } from '@/data/employees';
import { USE_HTTP } from './client';
import { http } from './http';
import { readJSON, writeJSON } from './local';

const KEY = 'lms:departments';
const SEED = Array.from(new Set(EMPLOYEES.map((e) => e.department))).sort();

function all(): string[] {
  return readJSON<string[]>(KEY, SEED);
}

/** `companyId` is Admin-only (target company); HR/employees are scoped by their token. */
export interface DepartmentApi {
  list(companyId?: string): Promise<string[]>;
  create(name: string, companyId?: string): Promise<string[]>;
  remove(name: string, companyId?: string): Promise<string[]>;
}

const local: DepartmentApi = {
  async list() {
    return all();
  },
  async create(name) {
    const n = name.trim();
    const cur = all();
    if (n && !cur.some((d) => d.toLowerCase() === n.toLowerCase())) {
      const next = [...cur, n].sort();
      writeJSON(KEY, next);
      return next;
    }
    return cur;
  },
  async remove(name) {
    const next = all().filter((d) => d !== name);
    writeJSON(KEY, next);
    return next;
  },
};

const companyQuery = (companyId?: string) => (companyId ? `?companyId=${encodeURIComponent(companyId)}` : '');

const remote: DepartmentApi = {
  list: (companyId) => http<string[]>(`/departments${companyQuery(companyId)}`),
  create: (name, companyId) =>
    http<string[]>(`/departments${companyQuery(companyId)}`, { method: 'POST', body: JSON.stringify({ name }) }),
  remove: (name, companyId) =>
    http<string[]>(`/departments/${encodeURIComponent(name)}${companyQuery(companyId)}`, { method: 'DELETE' }),
};

export const departmentApi: DepartmentApi = USE_HTTP ? remote : local;

/** Sync read for non-async contexts (defaults/SSR-safe). */
export function readDepartments(): string[] {
  return all();
}
