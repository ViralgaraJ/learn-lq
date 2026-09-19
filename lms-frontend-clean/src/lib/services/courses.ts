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
  sections: { id: number; title: string; duration: string }[];
  schedule: { startDate: string; videosPerRelease: number; releaseIntervalDays: number };
}

/** One lesson's inclusion/order for a specific company's curriculum. */
export interface CompanySectionConfig {
  position: number;
  title: string;
  enabled: boolean;
  displayPosition: number | null;
}

export interface CourseApi {
  list(): Promise<Course[]>;
  get(slug: string): Promise<Course | null>;
  create(input: CourseInput): Promise<Course>;
  update(slug: string, input: CourseInput): Promise<Course>;
  getCompanyConfig(slug: string, companyId: string): Promise<CompanySectionConfig[]>;
  updateCompanyConfig(slug: string, companyId: string, config: CompanySectionConfig[]): Promise<void>;
}

export const courseApi: CourseApi = {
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
};
