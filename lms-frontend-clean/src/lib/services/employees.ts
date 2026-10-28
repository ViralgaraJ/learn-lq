import { EMPLOYEES, type EmployeeRecord } from '@/data/employees';
import { API_BASE, USE_HTTP } from './client';
import { ApiError, http } from './http';
import { genId, readJSON, writeJSON } from './local';
import { localDateString } from '@/lib/utils';

const KEY = 'lms:employees';

function all(): EmployeeRecord[] {
  return readJSON<EmployeeRecord[]>(KEY, EMPLOYEES);
}

export interface NewEmployeeInput {
  fullName: string;
  email: string;
  department: string;
  /** When they joined the company, ISO yyyy-mm-dd. */
  joinedAt: string;
  /** When their first series opens, ISO yyyy-mm-dd (HR only; the server defaults it to today). */
  programStartDate?: string;
}

/** What HR can edit on an employee. */
export interface EmployeeChanges {
  fullName?: string;
  department?: string;
  /** When they joined the company, ISO yyyy-mm-dd. Doesn't move their learning schedule. */
  joinedAt?: string;
}

export interface BulkImportRowResult {
  row: number;
  email: string | null;
  created: boolean;
  reason: string | null;
}

export interface BulkImportResult {
  created: number;
  skipped: number;
  rows: BulkImportRowResult[];
}

export interface EmployeeApi {
  list(companyId?: string): Promise<EmployeeRecord[]>;
  get(id: string): Promise<EmployeeRecord | null>;
  create(input: NewEmployeeInput): Promise<EmployeeRecord>;
  /** CSV columns: fullName,email,department,joinedAt,programStartDate (dates optional, default to today). */
  bulkImport(file: File, companyId?: string): Promise<BulkImportResult>;
  /** HR/Admin: change the name and/or department (the email stays the employee's own). */
  update(id: string, changes: EmployeeChanges): Promise<EmployeeRecord>;
  /** Activate or deactivate an employee's account. */
  setStatus(id: string, status: 'ACTIVE' | 'INACTIVE'): Promise<EmployeeRecord>;
  /** Re-sends the set-password invitation to an employee stuck in PENDING. */
  resendInvite(id: string): Promise<void>;
  /** Permanently removes the employee, along with their progress and quiz attempts. */
  remove(id: string): Promise<void>;
}

const local: EmployeeApi = {
  async list() {
    return all();
  },
  async get(id) {
    return all().find((e) => e.id === id) ?? null;
  },
  async create(input) {
    const emp: EmployeeRecord = {
      id: genId('emp'),
      fullName: input.fullName.trim(),
      email: input.email.trim().toLowerCase(),
      department: input.department,
      joinedAt: input.joinedAt,
      programStartDate: input.programStartDate ?? localDateString(),
      completedByCourseSlug: {},
    };
    writeJSON(KEY, [emp, ...all()]);
    return emp;
  },
  async bulkImport(file) {
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const header = (lines[0] ?? '').split(',').map((h) => h.trim().toLowerCase());
    const idx = (name: string) => header.indexOf(name);
    const rows: BulkImportRowResult[] = [];
    const existing = all();
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map((c) => c.trim());
      const email = (cols[idx('email')] ?? '').toLowerCase() || null;
      const fullName = cols[idx('fullname')] ?? '';
      const department = cols[idx('department')] ?? '';
      const joinedAt = cols[idx('joinedat')] || localDateString();
      const row = i + 1;
      if (!fullName || !email || !department) {
        rows.push({ row, email, created: false, reason: 'Missing required field' });
        continue;
      }
      if (existing.some((e) => e.email.toLowerCase() === email)) {
        rows.push({ row, email, created: false, reason: 'An account with this email already exists' });
        continue;
      }
      existing.push({ id: genId('emp'), fullName, email, department, joinedAt, completedByCourseSlug: {} });
      rows.push({ row, email, created: true, reason: null });
    }
    writeJSON(KEY, existing);
    const created = rows.filter((r) => r.created).length;
    return { created, skipped: rows.length - created, rows };
  },
  async update(id, changes) {
    const list = all();
    const emp = list.find((e) => e.id === id);
    if (!emp) throw new Error('Employee not found');
    if (changes.fullName !== undefined) emp.fullName = changes.fullName.trim();
    if (changes.department !== undefined) emp.department = changes.department;
    if (changes.joinedAt !== undefined) emp.joinedAt = changes.joinedAt;
    writeJSON(KEY, list);
    return emp;
  },
  async setStatus(id, status) {
    const list = all();
    const emp = list.find((e) => e.id === id);
    if (!emp) throw new Error('Employee not found');
    emp.status = status;
    writeJSON(KEY, list);
    return emp;
  },
  async resendInvite() {
    // No-op in the local adapter — there's no real mailer to resend from.
  },
  async remove(id) {
    writeJSON(KEY, all().filter((e) => e.id !== id));
  },
};

const remote: EmployeeApi = {
  list: (companyId) => http<EmployeeRecord[]>(`/employees${companyId ? `?companyId=${encodeURIComponent(companyId)}` : ''}`),
  get: (id) => http<EmployeeRecord | null>(`/employees/${id}`),
  create: (input) => http<EmployeeRecord>('/employees', { method: 'POST', body: JSON.stringify(input) }),
  async bulkImport(file, companyId) {
    const form = new FormData();
    form.append('file', file);
    const qs = companyId ? `?companyId=${encodeURIComponent(companyId)}` : '';
    // Multipart — let the browser set the boundary; the proxy streams it to the backend.
    const res = await fetch(`${API_BASE}/employees/import${qs}`, { method: 'POST', body: form });
    if (!res.ok) {
      let message = `Import failed (${res.status})`;
      let code: string | undefined;
      try {
        const body = await res.json();
        message = body?.message ?? message;
        code = typeof body?.code === 'string' ? body.code : undefined;
      } catch { /* non-JSON */ }
      throw new ApiError(res.status, message, code);
    }
    return res.json();
  },
  update: (id, changes) => http<EmployeeRecord>(`/employees/${id}`, { method: 'PATCH', body: JSON.stringify(changes) }),
  setStatus: (id, status) => http<EmployeeRecord>(`/employees/${id}/status?value=${status}`, { method: 'PATCH' }),
  resendInvite: (id) => http<void>(`/employees/${id}/resend-invite`, { method: 'POST' }),
  remove: (id) => http<void>(`/employees/${id}`, { method: 'DELETE' }),
};

export const employeeApi: EmployeeApi = USE_HTTP ? remote : local;
