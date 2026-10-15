import { http } from './http';

/** Platform-wide settings an admin can change at runtime (GET/PUT /settings). */
export interface PlatformSettings {
  defaultVideosPerRelease: number;
  defaultReleaseIntervalDays: number;
  defaultPassingScorePct: number;
  /** Percent of a video an employee must watch for the lesson to count as complete. */
  completionThresholdPct: number;
  selfRegistrationEnabled: boolean;
  /** Learners may replay lessons they have finished (video watched, quiz passed). */
  allowRewatchCompleted: boolean;
  /** HR may review a lesson again after watching it to the end. */
  hrAllowRewatchReviewed: boolean;
  updatedAt: string;
  updatedByName?: string | null;
}

export type PlatformSettingsInput = Omit<PlatformSettings, 'updatedAt' | 'updatedByName'>;

/** Read-only health of the moving parts (GET /settings/system). */
export interface SystemStatus {
  database: boolean;
  storage: boolean;
  emailDelivery: boolean;
  deadlineJob: boolean;
  timezone: string;
  javaVersion: string;
  uptimeSeconds: number;
  companies: number;
  users: number;
  courses: number;
}

export const settingsApi = {
  get: () => http<PlatformSettings>('/settings'),
  update: (input: PlatformSettingsInput) => http<PlatformSettings>('/settings', { method: 'PUT', body: JSON.stringify(input) }),
  system: () => http<SystemStatus>('/settings/system'),
};
