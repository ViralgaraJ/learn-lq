import { API_BASE } from './client';
import { http } from './http';

/** What the platform returns after erasing a company for good. */
export interface CompanyErasure {
  companyName: string;
  peopleDeleted: number;
  erasedAt: string;
  /** Nightly backups are kept 14 days: after this the data is gone from all of them too. */
  goneFromBackupsBy: string;
}

export const privacyApi = {
  /** Download link: everything kept about the signed-in person, as JSON. */
  myDataUrl: () => `${API_BASE}/auth/me/data-export`,
  /** Admin download link: one person's data, as JSON. */
  userDataUrl: (userId: string) => `${API_BASE}/users/${encodeURIComponent(userId)}/data-export`,
  /** Admin download link: a whole company as a ZIP (company.json, people.csv, one file per person). */
  companyDataUrl: (companyId: string) => `${API_BASE}/companies/${encodeURIComponent(companyId)}/data-export`,
  /** Admin: erase a company and everyone in it. `confirmName` must be the company's exact name. */
  eraseCompany: (companyId: string, confirmName: string) =>
    http<CompanyErasure>(`/companies/${encodeURIComponent(companyId)}/erase`, {
      method: 'POST',
      body: JSON.stringify({ confirmName }),
    }),
};

/** True when what the admin typed matches the company name (ignoring spaces around it, like the server). */
export function confirmsName(typed: string, name: string): boolean {
  return typed.trim() === name.trim() && typed.trim().length > 0;
}
