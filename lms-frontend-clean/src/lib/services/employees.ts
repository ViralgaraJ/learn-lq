import { EMPLOYEES, type EmployeeRecord } from '@/data/employees';
import { USE_HTTP } from './client';
import { http } from './http';
import { genId, readJSON, writeJSON } from './local';

const KEY = 'lms:employees';

function all(): EmployeeRecord[] {
  return readJSON<EmployeeRecord[]>(KEY, EMPLOYEES);
}

export interface NewEmployeeInput {
  fullName: string;
  email: string;
  department: string;
  /** ISO yyyy-mm-dd. */
  joinedAt: string;
}

export interface EmployeeApi {
  list(companyId?: string): Promise<EmployeeRecord[]>;
  get(id: string): Promise<EmployeeRecord | null>;
  create(input: NewEmployeeInput): Promise<EmployeeRecord>;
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
      completedByCourseSlug: {},
    };
    writeJSON(KEY, [emp, ...all()]);
    return emp;
  },
};

const remote: EmployeeApi = {
  list: (companyId) => http<EmployeeRecord[]>(`/employees${companyId ? `?companyId=${encodeURIComponent(companyId)}` : ''}`),
  get: (id) => http<EmployeeRecord | null>(`/employees/${id}`),
  create: (input) => http<EmployeeRecord>('/employees', { method: 'POST', body: JSON.stringify(input) }),
};

export const employeeApi: EmployeeApi = USE_HTTP ? remote : local;
