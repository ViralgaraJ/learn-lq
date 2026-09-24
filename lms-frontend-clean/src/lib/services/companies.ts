import type { Company } from '@/types';
import { http } from './http';

export interface NewCompanyInput {
  name: string;
  domain?: string;
  logoUrl?: string;
  /** Standard departments to create with the company (department catalogue ids). */
  catalogIds?: string[];
  /** Company-only departments to create with it. */
  customDepartments?: string[];
  /** Courses the company gets access to straight away. */
  courseSlugs?: string[];
}

export interface UpdateCompanyInput {
  name?: string;
  domain?: string;
  logoUrl?: string;
  active?: boolean;
}

/** One course, from one company's point of view — whether it has been granted access. */
export interface CourseAssignmentRow {
  slug: string;
  title: string;
  phase: number;
  published: boolean;
  assigned: boolean;
  employeesInProgress: number;
}

/** Company (tenant) administration — Admin only. Backend /companies. */
export interface CompanyApi {
  list(): Promise<Company[]>;
  create(input: NewCompanyInput): Promise<Company>;
  update(id: string, input: UpdateCompanyInput): Promise<Company>;
  /** Permanently delete an EMPTY company (the backend refuses if it still has users). */
  remove(id: string): Promise<void>;
  /** The whole course catalog, flagged with whether this company currently has access to each one. */
  listCourses(id: string): Promise<CourseAssignmentRow[]>;
  /** Grants this company access to a course. */
  assignCourse(id: string, slug: string): Promise<void>;
  /** Revokes this company's access to a course (its curriculum customization is kept for if it's re-granted). */
  unassignCourse(id: string, slug: string): Promise<void>;
}

export const companyApi: CompanyApi = {
  list: () => http<Company[]>('/companies'),
  create: (input) => http<Company>('/companies', { method: 'POST', body: JSON.stringify(input) }),
  update: (id, input) => http<Company>(`/companies/${id}`, { method: 'PUT', body: JSON.stringify(input) }),
  remove: (id) => http<void>(`/companies/${id}`, { method: 'DELETE' }),
  listCourses: (id) => http<CourseAssignmentRow[]>(`/companies/${id}/courses`),
  assignCourse: (id, slug) => http<void>(`/companies/${id}/courses/${encodeURIComponent(slug)}`, { method: 'POST' }),
  unassignCourse: (id, slug) => http<void>(`/companies/${id}/courses/${encodeURIComponent(slug)}`, { method: 'DELETE' }),
};
