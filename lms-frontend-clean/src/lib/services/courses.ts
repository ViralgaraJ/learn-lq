import type { Course } from '@/data/courses';
import { http } from './http';

/**
 * Course catalog from the backend (GET /courses, /courses/{slug}). The backend
 * CourseResponse mirrors the frontend `Course` type 1:1 (slug, phase, sections,
 * schedule, presenterIds), so this is a typed passthrough. Per-section
 * `completed` is always false here — real completion is overlaid from the
 * progress API per user; lesson videos are admin-uploaded HLS assets.
 */
/** Matches the backend CourseInput (CatalogDtos). Sections carry a 1-based id. */
export interface CourseInput {
  slug: string;
  phase: number;
  title: string;
  subtitle: string;
  totalDuration: string;
  level: string;
  presenterIds: string[];
  /**
   * `id` is the lesson's new position (1..n in list order); `from` is the position it had
   * when the editor loaded (null/absent for a new lesson), so a reorder or delete keeps
   * each lesson's video, quiz and progress with the right lesson.
   */
  sections: { id: number; title: string; duration: string; from?: number | null }[];
  schedule: { startDate: string; videosPerRelease: number; releaseIntervalDays: number };
}

/** One lesson's inclusion/order for a specific company's curriculum. */
export interface CompanySectionConfig {
  position: number;
  title: string;
  enabled: boolean;
  displayPosition: number | null;
}

/** Admin course-management row (GET /courses/admin/overview): catalog fields plus content and employee stats. */
export interface CourseAdminRow {
  slug: string;
  phase: number;
  title: string;
  subtitle: string | null;
  level: 'Foundational' | 'Intermediate' | 'Advanced';
  totalDuration: string | null;
  published: boolean;
  sections: number;
  videosReady: number;
  quizzes: number;
  presenters: number;
  /** Presenter slugs assigned to the course. */
  presenterIds: string[];
  /** Active employees who started the course: watched any part of any lesson (same as Analytics). */
  employees: number;
  /** Employees who completed every lesson. */
  completed: number;
  startDate: string;
  videosPerRelease: number;
  releaseIntervalDays: number;
  updatedAt: string;
  /** Anyone, deactivated included, has progress in it: it can't be deleted, only unpublished. */
  hasLearnerData?: boolean;
}

/** One company, from one course's point of view — the reverse of CourseAssignmentRow. */
export interface CompanyAssignmentRow {
  companyId: string;
  companyName: string;
  assigned: boolean;
  employeesInProgress: number;
}

/** What is attached to a lesson (GET /courses/{slug}/lessons/usage, admin). */
export interface LessonUsage {
  position: number;
  /** READY, PROCESSING, UPLOADING, FAILED, PENDING… Absent when no video was uploaded. */
  videoStatus?: string | null;
  hasQuiz: boolean;
  /** Employees with progress on this lesson. */
  learners: number;
}

export interface CourseApi {
  adminOverview(): Promise<CourseAdminRow[]>;
  setPublished(slug: string, published: boolean): Promise<Course>;
  remove(slug: string): Promise<void>;
  list(): Promise<Course[]>;
  get(slug: string): Promise<Course | null>;
  create(input: CourseInput): Promise<Course>;
  update(slug: string, input: CourseInput): Promise<Course>;
  getCompanyConfig(slug: string, companyId: string): Promise<CompanySectionConfig[]>;
  updateCompanyConfig(slug: string, companyId: string, config: CompanySectionConfig[]): Promise<void>;
  /** Every company, flagged with whether it currently has access to this course. */
  listCompanies(slug: string): Promise<CompanyAssignmentRow[]>;
  lessonUsage(slug: string): Promise<LessonUsage[]>;
}

export const courseApi: CourseApi = {
  adminOverview: () => http<CourseAdminRow[]>('/courses/admin/overview'),
  lessonUsage: (slug) => http<LessonUsage[]>(`/courses/${encodeURIComponent(slug)}/lessons/usage`),
  setPublished: (slug, published) =>
    http<Course>(`/courses/${encodeURIComponent(slug)}/published?value=${published}`, { method: 'PUT' }),
  remove: (slug) => http<void>(`/courses/${encodeURIComponent(slug)}`, { method: 'DELETE' }),
  list: () => http<Course[]>('/courses'),
  async get(slug) {
    try {
      return await http<Course>(`/courses/${encodeURIComponent(slug)}`);
    } catch {
      return null;
    }
  },
  create: (input) => http<Course>('/courses', { method: 'POST', body: JSON.stringify(input) }),
  update: (slug, input) =>
    http<Course>(`/courses/${encodeURIComponent(slug)}`, { method: 'PUT', body: JSON.stringify(input) }),
  getCompanyConfig: (slug, companyId) =>
    http<CompanySectionConfig[]>(`/courses/${encodeURIComponent(slug)}/company-config?companyId=${encodeURIComponent(companyId)}`),
  updateCompanyConfig: (slug, companyId, config) =>
    http<void>(`/courses/${encodeURIComponent(slug)}/company-config?companyId=${encodeURIComponent(companyId)}`, {
      method: 'PUT',
      body: JSON.stringify(config.map((c) => ({ position: c.position, enabled: c.enabled, displayPosition: c.displayPosition }))),
    }),
  listCompanies: (slug) => http<CompanyAssignmentRow[]>(`/courses/${encodeURIComponent(slug)}/companies`),
};
