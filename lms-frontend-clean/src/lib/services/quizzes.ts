import { SEED_QUIZZES, type QuizDef, type QuizInput } from '@/data/quizzes';
import { USE_HTTP } from './client';
import { http } from './http';
import { genId, readJSON, writeJSON } from './local';

const KEY = 'lms:quizzes';

function all(): QuizDef[] {
  return readJSON<QuizDef[]>(KEY, SEED_QUIZZES);
}

/** Admin quiz-management row (GET /quizzes/admin/overview). */
export interface QuizAdminRow {
  id: string;
  title: string;
  courseSlug: string;
  courseTitle: string;
  coursePublished: boolean;
  sectionId: number;
  lessonTitle: string;
  passingScorePct: number;
  questions: number;
  /** Total attempts made by employees. */
  attempts: number;
  /** Distinct employees who attempted it. */
  employees: number;
  /** Distinct employees who passed. */
  passedEmployees: number;
  avgScorePct: number;
  updatedAt: string;
}

export interface QuizApi {
  adminOverview(): Promise<QuizAdminRow[]>;
  /** HR: quizzes visible to their own company, with that company's employee results. */
  companyOverview(): Promise<QuizAdminRow[]>;
  list(): Promise<QuizDef[]>;
  listForCourse(courseSlug: string): Promise<QuizDef[]>;
  getForSection(courseSlug: string, sectionId: number): Promise<QuizDef | null>;
  get(id: string): Promise<QuizDef | null>;
  create(input: QuizInput): Promise<QuizDef>;
  update(id: string, input: QuizInput): Promise<QuizDef>;
  /** `force` confirms deleting a quiz that employees have already attempted. */
  remove(id: string, force?: boolean): Promise<void>;
}

const local: QuizApi = {
  async adminOverview() {
    return [];
  },
  async companyOverview() {
    return [];
  },
  async list() {
    return all();
  },
  async listForCourse(courseSlug) {
    return all().filter((q) => q.courseSlug === courseSlug);
  },
  async getForSection(courseSlug, sectionId) {
    return all().find((q) => q.courseSlug === courseSlug && q.sectionId === sectionId) ?? null;
  },
  async get(id) {
    return all().find((q) => q.id === id) ?? null;
  },
  async create(input) {
    const quiz: QuizDef = { ...input, id: genId('quiz') };
    writeJSON(KEY, [...all(), quiz]);
    return quiz;
  },
  async update(id, input) {
    const next = all().map((q) => (q.id === id ? { ...input, id } : q));
    writeJSON(KEY, next);
    return { ...input, id };
  },
  async remove(id, _force) {
    writeJSON(KEY, all().filter((q) => q.id !== id));
  },
};

const remote: QuizApi = {
  adminOverview: () => http<QuizAdminRow[]>('/quizzes/admin/overview'),
  companyOverview: () => http<QuizAdminRow[]>('/quizzes/company-overview'),
  list: () => http<QuizDef[]>('/quizzes'),
  listForCourse: (courseSlug) => http<QuizDef[]>(`/quizzes?courseSlug=${encodeURIComponent(courseSlug)}`),
  getForSection: (courseSlug, sectionId) =>
    http<QuizDef | null>(`/quizzes?courseSlug=${encodeURIComponent(courseSlug)}&sectionId=${sectionId}`),
  get: (id) => http<QuizDef | null>(`/quizzes/${id}`),
  create: (input) => http<QuizDef>('/quizzes', { method: 'POST', body: JSON.stringify(input) }),
  update: (id, input) => http<QuizDef>(`/quizzes/${id}`, { method: 'PUT', body: JSON.stringify(input) }),
  remove: (id, force) => http<void>(`/quizzes/${id}${force ? '?force=true' : ''}`, { method: 'DELETE' }),
};

export const quizApi: QuizApi = USE_HTTP ? remote : local;
