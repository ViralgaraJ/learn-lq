import { http } from './http';

/** Which automatic email a template belongs to. */
export type EmailKind = 'reminder' | 'overdue' | 'hr';

export interface EmailTemplate {
  /** Wording currently in effect (custom text, or the built-in default). */
  subject: string;
  body: string;
  defaultSubject: string;
  defaultBody: string;
  customized: boolean;
  placeholders: string[];
}

export interface EmailSettings {
  companyId: string;
  companyName: string;
  reminderEnabled: boolean;
  reminderDaysBefore: number;
  overdueEmployeeEnabled: boolean;
  overdueHrEnabled: boolean;
  reminder: EmailTemplate;
  overdue: EmailTemplate;
  hr: EmailTemplate;
  /** False when the server can't actually send mail (MAIL_ENABLED off / no SMTP). */
  deliveryEnabled: boolean;
}

export interface TemplateInput { subject: string; body: string }

export interface EmailSettingsInput {
  reminderEnabled: boolean;
  reminderDaysBefore: number;
  overdueEmployeeEnabled: boolean;
  overdueHrEnabled: boolean;
  reminder: TemplateInput;
  overdue: TemplateInput;
  hr: TemplateInput;
}

export interface EmailPreview { subject: string; html: string }
export interface TestEmailResult { sent: boolean; message: string }

const q = (companyId: string) => `?companyId=${encodeURIComponent(companyId)}`;

/** Automatic deadline emails (reminder / overdue / HR digest). Admin only; one company at a time. */
export const emailSettingsApi = {
  get: (companyId: string) => http<EmailSettings>(`/email-settings${q(companyId)}`),
  update: (companyId: string, input: EmailSettingsInput) =>
    http<EmailSettings>(`/email-settings${q(companyId)}`, { method: 'PUT', body: JSON.stringify(input) }),
  preview: (companyId: string, type: EmailKind, subject: string, body: string) =>
    http<EmailPreview>(`/email-settings/preview${q(companyId)}`, { method: 'POST', body: JSON.stringify({ type, subject, body }) }),
  sendTest: (companyId: string, type: EmailKind, subject: string, body: string) =>
    http<TestEmailResult>(`/email-settings/test${q(companyId)}`, { method: 'POST', body: JSON.stringify({ type, subject, body }) }),
};
