import type { EmployeeSchedule } from '@/data/quizzes';
import { USE_HTTP } from './client';
import { http } from './http';
import { readJSON, writeJSON } from './local';

const KEY = 'lms:schedules';

function all(): Record<string, EmployeeSchedule> {
  return readJSON<Record<string, EmployeeSchedule>>(KEY, {});
}

export interface ScheduleApi {
  list(): Promise<EmployeeSchedule[]>;
  getForEmployee(employeeId: string): Promise<EmployeeSchedule | null>;
  setStartDate(employeeId: string, programStartDate: string): Promise<EmployeeSchedule>;
}

const local: ScheduleApi = {
  async list() {
    return Object.values(all());
  },
  async getForEmployee(employeeId) {
    return all()[employeeId] ?? null;
  },
  async setStartDate(employeeId, programStartDate) {
    const map = all();
    const record: EmployeeSchedule = { employeeId, programStartDate };
    map[employeeId] = record;
    writeJSON(KEY, map);
    return record;
  },
};

const remote: ScheduleApi = {
  list: () => http<EmployeeSchedule[]>('/schedules'),
  getForEmployee: (employeeId) => http<EmployeeSchedule | null>(`/schedules/${employeeId}`),
  setStartDate: (employeeId, programStartDate) =>
    http<EmployeeSchedule>(`/schedules/${employeeId}`, {
      method: 'PUT',
      body: JSON.stringify({ programStartDate }),
    }),
};

export const scheduleApi: ScheduleApi = USE_HTTP ? remote : local;

/**
 * Synchronous localStorage read of an employee's HR-set start date, for code
 * paths that can't be async (e.g. deriving schedules inside render helpers).
 * Returns null when unset or on the server. The async `scheduleApi` is the
 * canonical accessor; this is a convenience mirror of the same store.
 */
export function readProgramStartDate(employeeId: string): string | null {
  return all()[employeeId]?.programStartDate ?? null;
}
