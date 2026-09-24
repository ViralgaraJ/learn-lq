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

export interface CompanyEmailRow {
  companyId: string;
  companyName: string;
  active: boolean;
  reminderEnabled: boolean;
  reminderDaysBefore: number;
  overdueEmployeeEnabled: boolean;
  overdueHrEnabled: boolean;
  customized: boolean;
  sent7d: number;
  sent30d: number;
  lastSentAt?: string | null;
}

export type MailMode = 'LIVE' | 'SANDBOX' | 'OFF';

export interface EmailOverview {
  /** Daily deadline-email job on/off (set by an admin; the server's default until then). */
  schedulerEnabled: boolean;
  /** Hour of day (0–23, in `timezone`) the daily job runs. */
  runHour: number;
  lastRunDate?: string | null;
  timezone: string;
  nextRunAt?: string | null;
  deliveryEnabled: boolean;
  /** LIVE = every real user is emailed; SANDBOX = only the allow-list; OFF = nothing is sent. */
  mailMode: MailMode;
  sandboxAllowList: string[];
  sentToday: number;
  sent7d: number;
  sent30d: number;
  reminders30d: number;
  overdue30d: number;
  digests30d: number;
  companies: CompanyEmailRow[];
}

export type LogType = 'REMINDER' | 'OVERDUE_EMPLOYEE' | 'OVERDUE_HR';

export interface EmailLogRow {
  id: string;
  type: LogType;
  companyId: string;
  companyName: string;
  employeeName: string;
  recipient: string;
  courseSlug: string;
  courseTitle: string;
  sectionPosition: number;
  deadline: string;
  sentAt: string;
}

export interface EmailLogPage { items: EmailLogRow[]; page: number; size: number; total: number }

export interface RunSummary {
  dryRun: boolean;
  deliveryEnabled: boolean;
  companies: number;
  reminders: number;
  overdueEmployee: number;
  hrDigests: number;
  hrItems: number;
  skippedDuplicates: number;
  /** Recorded but not sent (sandbox mode, reserved address). */
  suppressed: number;
  failed: number;
  message: string;
}

export type OutboxStatus = 'QUEUED' | 'SENDING' | 'SENT' | 'FAILED' | 'SUPPRESSED';

/** One email the platform sent, is sending, or deliberately didn't send. */
export interface OutboxRow {
  id: string;
  kind: string;
  recipient: string;
  subject: string;
  status: OutboxStatus;
  suppressReason?: string | null;
  attempts: number;
  lastError?: string | null;
  createdAt: string;
  sentAt?: string | null;
  nextAttemptAt?: string | null;
  canResend: boolean;
}

export interface OutboxPage {
  items: OutboxRow[];
  page: number;
  size: number;
  total: number;
  /** Count per status over the last 24 hours. */
  last24h: Partial<Record<OutboxStatus, number>>;
}

export interface EmailPreview { subject: string; html: string }

const q = (companyId: string) => `?companyId=${encodeURIComponent(companyId)}`;

/** Automatic deadline emails (reminder / overdue / HR digest). Admin only; one company at a time. */
export const emailSettingsApi = {
  overview: () => http<EmailOverview>('/email-settings/overview'),
  log: (params: { companyId?: string; type?: LogType; page?: number; size?: number } = {}) => {
    const p = new URLSearchParams();
    if (params.companyId) p.set('companyId', params.companyId);
    if (params.type) p.set('type', params.type);
    p.set('page', String(params.page ?? 0));
    p.set('size', String(params.size ?? 15));
    return http<EmailLogPage>(`/email-settings/log?${p.toString()}`);
  },
  /** `dryRun` only counts what would go out; a real run emails people and records each send. */
  run: (dryRun: boolean, companyId?: string) =>
    http<RunSummary>(`/email-settings/run?dryRun=${dryRun}${companyId ? `&companyId=${encodeURIComponent(companyId)}` : ''}`, { method: 'POST' }),
  get: (companyId: string) => http<EmailSettings>(`/email-settings${q(companyId)}`),
  update: (companyId: string, input: EmailSettingsInput) =>
    http<EmailSettings>(`/email-settings${q(companyId)}`, { method: 'PUT', body: JSON.stringify(input) }),
  preview: (companyId: string, type: EmailKind, subject: string, body: string) =>
    http<EmailPreview>(`/email-settings/preview${q(companyId)}`, { method: 'POST', body: JSON.stringify({ type, subject, body }) }),
  /** Switch the daily job on/off and choose the hour it runs. */
  schedule: (enabled: boolean, hour: number) =>
    http<EmailOverview>('/email-settings/schedule', { method: 'PUT', body: JSON.stringify({ enabled, hour }) }),
  outbox: (params: { status?: OutboxStatus; q?: string; page?: number; size?: number } = {}) => {
    const p = new URLSearchParams();
    if (params.status) p.set('status', params.status);
    if (params.q) p.set('q', params.q);
    p.set('page', String(params.page ?? 0));
    p.set('size', String(params.size ?? 20));
    return http<OutboxPage>(`/email-settings/outbox?${p.toString()}`);
  },
  resend: (id: string) => http<void>(`/email-settings/outbox/${id}/resend`, { method: 'POST' }),
};
