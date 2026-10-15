import { http } from './http';

/** Platform-wide settings an admin can change at runtime (GET/PUT /settings). */
export interface PlatformSettings {
  defaultVideosPerRelease: number;
  defaultReleaseIntervalDays: number;
  defaultPassingScorePct: number;
  /** Percent of a video an employee must watch for the lesson to count as complete. */
  completionThresholdPct: number;
  selfRegistrationEnabled: boolean;
  /**
   * Times an employee may watch a finished lesson (video watched, quiz passed) again:
   * null = no limit, 0 = never. The API leaves the field out when there's no limit.
   */
  employeeRewatchLimit?: number | null;
  /** Times HR may watch a lesson again after reviewing it to the end: null/absent = no limit, 0 = never. */
  hrRewatchLimit?: number | null;
  updatedAt: string;
  updatedByName?: string | null;
}

/** What PUT /settings takes: every field, with "no limit" sent as an explicit null. */
export type PlatformSettingsInput = Omit<PlatformSettings, 'updatedAt' | 'updatedByName' | 'employeeRewatchLimit' | 'hrRewatchLimit'> & {
  employeeRewatchLimit: number | null;
  hrRewatchLimit: number | null;
};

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
