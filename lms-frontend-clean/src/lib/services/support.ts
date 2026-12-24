import { http } from './http';
import { formatDateTime } from '@/lib/utils';

/** Support hotline and email (SupportController): set by an admin, shown to employees and HR. */

export interface SupportContact {
  hotlinePhone?: string | null;
  hotlineHours?: string | null;
  supportEmail?: string | null;
  emailResponseTime?: string | null;
  note?: string | null;
}

export interface SupportContactSettings {
  contact: SupportContact;
  showOnSignIn: boolean;
  updatedAt: string;
  updatedByName?: string | null;
}

export interface SupportContactInput {
  hotlinePhone: string;
  hotlineHours: string;
  supportEmail: string;
  emailResponseTime: string;
  note: string;
  showOnSignIn: boolean;
}

export const SUPPORT_LIMITS = { phone: 32, hours: 120, email: 254, response: 120, note: 500 } as const;

const json = (body: unknown) => ({ body: JSON.stringify(body) });

export const supportApi = {
  contact: () => http<SupportContact>('/support/contact'),
  settings: () => http<SupportContactSettings>('/support/contact/settings'),
  update: (input: SupportContactInput) =>
    http<SupportContactSettings>('/support/contact', { method: 'PUT', ...json(input) }),
};

/** True when there's a phone or an email to contact. */
export const hasSupportContact = (c: SupportContact | null | undefined): c is SupportContact =>
  !!c && (!!c.hotlinePhone || !!c.supportEmail);

/** "+94 11 234-5678" → "tel:+94112345678". */
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;

/** Fired to open the Help & support dialog from anywhere in the dashboard. */
export const OPEN_SUPPORT_EVENT = 'lms:open-support';
export const openSupport = () => window.dispatchEvent(new Event(OPEN_SUPPORT_EVENT));

/**
 * A mailto: link with the subject and the details support needs already filled in, so
 * the person only has to describe the problem.
 */
export function supportMailto(
  email: string,
  who?: { name?: string | null; email?: string | null; role?: string },
  subjectLine?: string,
): string {
  const lines = [
    'Hello Spaize Trans support,',
    '',
    'What happened:',
    '',
    '',
    'What I was trying to do:',
    '',
    '',
    '---',
    who?.name ? `Name: ${who.name}` : null,
    who?.email ? `Account email: ${who.email}` : null,
    who?.role ? `Role: ${who.role}` : null,
    typeof window !== 'undefined' ? `Page: ${window.location.href}` : null,
    `Sent: ${formatDateTime(new Date().toISOString())}`,
  ].filter((l): l is string => l !== null);
  const subject = subjectLine ?? `Support request${who?.name ? ` from ${who.name}` : ''}`;
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join('\n'))}`;
}
