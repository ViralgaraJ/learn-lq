import { EMPLOYEES } from '@/data/employees';
import { USE_HTTP } from './client';
import { http } from './http';
import { readJSON, writeJSON } from './local';

const KEY = 'lms:departments';
const SEED = Array.from(new Set(EMPLOYEES.map((e) => e.department))).sort();

function all(): string[] {
  return readJSON<string[]>(KEY, SEED);
}

/** One department with its headcount (admin management view, backend /departments/details). */
export interface DepartmentDetail {
  id: string;
  name: string;
  companyId: string;
  companyName: string;
  /** Everyone assigned to it (any role). */
  members: number;
  /** Just the employees among them. */
  employees: number;
  createdAt: string;
  /** Catalogue entry this is the company's copy of; null for a company-only department. */
  catalogId: string | null;
  /** The catalogue name (differs from `name` when the company renamed its copy). */
  standardName: string | null;
}

/** Where one standard department is in use. */
export interface CatalogCompanyUse {
  companyId: string;
  companyName: string;
  departmentId: string;
  /** The company's own name for it (differs if renamed locally). */
  localName: string;
  members: number;
}

/** A standard department from the shared catalogue (GET /department-catalog). */
export interface CatalogEntry {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  /** Pre-ticked when a new company is created. */
  isDefault: boolean;
  /** Archived entries stay on existing companies but are no longer offered. */
  active: boolean;
  sortOrder: number;
  companies: CatalogCompanyUse[];
  totalMembers: number;
}

export interface CatalogEntryInput {
  name?: string;
  code?: string;
  description?: string;
  isDefault?: boolean;
  active?: boolean;
  sortOrder?: number;
}

/** Standard departments shared across companies (admin only). */
export const departmentCatalogApi = {
  list: () => http<CatalogEntry[]>('/department-catalog'),
  create: (input: CatalogEntryInput) =>
    http<CatalogEntry>('/department-catalog', { method: 'POST', body: JSON.stringify(input) }),
  update: (id: string, input: CatalogEntryInput) =>
    http<CatalogEntry>(`/department-catalog/${id}`, { method: 'PUT', body: JSON.stringify(input) }),
  /** Archives the entry; companies keep their departments. */
  archive: (id: string) => http<void>(`/department-catalog/${id}`, { method: 'DELETE' }),
  /** Deletes the entry for good; the server refuses while any company uses it. */
  deletePermanently: (id: string) => http<void>(`/department-catalog/${id}?permanent=true`, { method: 'DELETE' }),
  addToCompanies: (id: string, companyIds: string[]) =>
    http<{ added: number; linked: number; alreadyHad: number }>(`/department-catalog/${id}/companies`, {
      method: 'POST',
      body: JSON.stringify({ companyIds }),
    }),
  /** People in the company's copy must be moved (`moveTo`) or explicitly left unassigned. */
  removeFromCompany: (id: string, companyId: string, opts: { moveTo?: string; unassign?: boolean } = {}) => {
    const q = new URLSearchParams();
    if (opts.moveTo) q.set('moveTo', opts.moveTo);
    if (opts.unassign) q.set('unassign', 'true');
    const qs = q.toString();
    return http<void>(`/department-catalog/${id}/companies/${companyId}${qs ? `?${qs}` : ''}`, { method: 'DELETE' });
  },
};

/** Admin-only management calls, addressed by department id. */
export const departmentAdminApi = {
  details: (companyId?: string) =>
    http<DepartmentDetail[]>(`/departments/details${companyId ? `?companyId=${encodeURIComponent(companyId)}` : ''}`),
  rename: (id: string, name: string) =>
    http<DepartmentDetail>(`/departments/id/${id}`, { method: 'PUT', body: JSON.stringify({ name }) }),
  /** Members must be moved (`moveTo`) or explicitly left unassigned; the backend refuses otherwise. */
  remove: (id: string, opts: { moveTo?: string; unassign?: boolean } = {}) => {
    const q = new URLSearchParams();
    if (opts.moveTo) q.set('moveTo', opts.moveTo);
    if (opts.unassign) q.set('unassign', 'true');
    const qs = q.toString();
    return http<void>(`/departments/id/${id}${qs ? `?${qs}` : ''}`, { method: 'DELETE' });
  },
};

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
