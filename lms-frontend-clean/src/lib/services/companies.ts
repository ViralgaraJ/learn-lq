import type { Company } from '@/types';
import { http } from './http';

export interface NewCompanyInput {
  name: string;
  domain?: string;
  logoUrl?: string;
}

export interface UpdateCompanyInput {
  name?: string;
  domain?: string;
  logoUrl?: string;
  active?: boolean;
}

/** Company (tenant) administration — Admin only. Backend /companies. */
export interface CompanyApi {
  list(): Promise<Company[]>;
  create(input: NewCompanyInput): Promise<Company>;
  update(id: string, input: UpdateCompanyInput): Promise<Company>;
  /** Permanently delete an EMPTY company (the backend refuses if it still has users). */
  remove(id: string): Promise<void>;
}

export const companyApi: CompanyApi = {
  list: () => http<Company[]>('/companies'),
  create: (input) => http<Company>('/companies', { method: 'POST', body: JSON.stringify(input) }),
  update: (id, input) => http<Company>(`/companies/${id}`, { method: 'PUT', body: JSON.stringify(input) }),
  remove: (id) => http<void>(`/companies/${id}`, { method: 'DELETE' }),
};
