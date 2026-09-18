import { SEED_QUIZZES, type QuizDef, type QuizInput } from '@/data/quizzes';
import { USE_HTTP } from './client';
import { http } from './http';
import { genId, readJSON, writeJSON } from './local';

const KEY = 'lms:quizzes';

function all(): QuizDef[] {
  return readJSON<QuizDef[]>(KEY, SEED_QUIZZES);
}

export interface QuizApi {
  list(): Promise<QuizDef[]>;
  listForCourse(courseSlug: string): Promise<QuizDef[]>;
  getForSection(courseSlug: string, sectionId: number): Promise<QuizDef | null>;
  get(id: string): Promise<QuizDef | null>;
  create(input: QuizInput): Promise<QuizDef>;
  update(id: string, input: QuizInput): Promise<QuizDef>;
  remove(id: string): Promise<void>;
}

const local: QuizApi = {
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
  async remove(id) {
    writeJSON(KEY, all().filter((q) => q.id !== id));
  },
};

const remote: QuizApi = {
  list: () => http<QuizDef[]>('/quizzes'),
  listForCourse: (courseSlug) => http<QuizDef[]>(`/quizzes?courseSlug=${encodeURIComponent(courseSlug)}`),
  getForSection: (courseSlug, sectionId) =>
    http<QuizDef | null>(`/quizzes?courseSlug=${encodeURIComponent(courseSlug)}&sectionId=${sectionId}`),
  get: (id) => http<QuizDef | null>(`/quizzes/${id}`),
  create: (input) => http<QuizDef>('/quizzes', { method: 'POST', body: JSON.stringify(input) }),
  update: (id, input) => http<QuizDef>(`/quizzes/${id}`, { method: 'PUT', body: JSON.stringify(input) }),
  remove: (id) => http<void>(`/quizzes/${id}`, { method: 'DELETE' }),
};

export const quizApi: QuizApi = USE_HTTP ? remote : local;
