import type { Presenter } from '@/data/presenters';
import { http } from './http';

/**
 * Presenter directory from the backend (GET /presenters, /presenters/{id}).
 * PresenterResponse mirrors the frontend `Presenter` type (id=slug, name,
 * title, photoUrl, bio, socials), so this is a typed passthrough.
 */
/** Matches the backend PresenterInput (CatalogDtos); id is the URL slug. */
export interface PresenterInput {
  id: string;
  name: string;
  title: string;
  photoUrl?: string;
  bio: string;
  socials: { kind: string; label: string; href: string }[];
}

export interface PresenterApi {
  list(): Promise<Presenter[]>;
  get(id: string): Promise<Presenter | null>;
  create(input: PresenterInput): Promise<Presenter>;
  update(id: string, input: PresenterInput): Promise<Presenter>;
}

export const presenterApi: PresenterApi = {
  list: () => http<Presenter[]>('/presenters'),
  async get(id) {
    try {
      return await http<Presenter>(`/presenters/${encodeURIComponent(id)}`);
    } catch {
      return null;
    }
  },
  create: (input) => http<Presenter>('/presenters', { method: 'POST', body: JSON.stringify(input) }),
  update: (id, input) =>
    http<Presenter>(`/presenters/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(input) }),
};
