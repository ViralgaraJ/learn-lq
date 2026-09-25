/**
 * Backend service layer. Import services from '@/lib/services'. Every adapter
 * talks to Spring Boot through the same-origin BFF proxy (/api/backend); there
 * is no localStorage fallback. Server Components use '@/lib/server/api' instead.
 */
export { quizApi, type QuizApi, type QuizAdminRow } from './quizzes';
export { accountApi, profilePhotoApi, type AcceptInviteResult } from './account';
export { companyApi, type CompanyApi, type NewCompanyInput, type UpdateCompanyInput, type CourseAssignmentRow } from './companies';
export { analyticsApi, type AnalyticsScope } from './analytics';
export { scheduleApi, readProgramStartDate, type ScheduleApi } from './schedules';
export { progressApi, type ProgressApi } from './progress';
export {
  departmentApi, departmentAdminApi, departmentCatalogApi, readDepartments,
  type DepartmentApi, type DepartmentDetail, type CatalogEntry, type CatalogEntryInput, type CatalogCompanyUse,
} from './departments';
export { employeeApi, type EmployeeApi, type NewEmployeeInput, type BulkImportResult, type BulkImportRowResult } from './employees';
export { emailSettingsApi, type EmailSettings, type EmailSettingsInput, type EmailKind, type EmailTemplate } from './emailSettings';
export { accessRequestApi, type AccessRequest } from './accessRequests';
export { notificationApi, type NotificationApi } from './notifications';
export { type CompanyRow } from './analytics';
export { settingsApi, type PlatformSettings, type PlatformSettingsInput, type SystemStatus } from './settings';
export { courseApi, type CourseApi, type CompanySectionConfig, type CourseAdminRow, type CompanyAssignmentRow, type LessonUsage } from './courses';
export { presenterApi, type PresenterApi } from './presenters';
export {
  sessionApi, type DeviceSession, type SessionEvent, type SessionLimitMode, type EffectivePolicy, type UserSessions,
  type PlatformSessionPolicy, type CompanySessionPolicy, type CompanySessionPolicyResponse,
} from './sessions';
export { userApi, type UserApi, type NewUserInput, type UpdateUserInput } from './users';
export { ApiError } from './http';
export { USE_HTTP, API_BASE } from './client';
