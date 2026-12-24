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
export { employeeApi, employeePageQueryString, type EmployeeApi, type EmployeePage, type EmployeePageQuery, type EmployeeSort, type EmployeeTab, type EmployeeChanges, type NewEmployeeInput, type BulkImportResult, type BulkImportRowResult } from './employees';
export { emailSettingsApi, type EmailSettings, type EmailSettingsInput, type EmailKind, type EmailTemplate } from './emailSettings';
export { accessRequestApi, type AccessRequest } from './accessRequests';
export { notificationApi, type NotificationApi } from './notifications';
export { type CompanyRow } from './analytics';
export { settingsApi, type PlatformSettings, type PlatformSettingsInput, type SystemStatus } from './settings';
export { courseApi, type CourseApi, type CompanySectionConfig, type CourseAdminRow, type CompanyAssignmentRow, type LessonUsage } from './courses';
export { presenterApi, type PresenterApi } from './presenters';
export {
  seatApi, refreshSeats, SEATS_EVENT, SEAT_LIMIT_CODE,
  type CompanySeats, type MySeats, type SeatGrant, type SeatOverview, type SeatPackage, type SeatPackageInput,
  type SeatRequest, type SeatRequestStatus, type SeatUsage,
} from './seats';
export {
  auditApi, auditQueryString, auditLastSeen, markAuditSeen, AUDIT_BADGE_EVENT, AUDIT_PAGE_SIZE,
  type AuditCategory, type AuditEntry, type AuditPage, type AuditQuery, type AuditSummary,
} from './audit';
export {
  feedbackApi, feedbackQueryString, refreshFeedbackBadge, FEEDBACK_BADGE_EVENT, FEEDBACK_COMMENT_MIN, FEEDBACK_COMMENT_MAX, FEEDBACK_REPLY_MAX, FEEDBACK_PAGE_SIZE,
  type AdminFeedback, type FeedbackInput, type FeedbackPage, type FeedbackQuery, type FeedbackRatings,
  type FeedbackSeriesRef, type FeedbackSeriesStat, type FeedbackSort, type FeedbackStatus, type FeedbackSummary,
  type MyFeedback, type MyFeedbackOverview, type SeriesFeedbackState,
} from './feedback';
export {
  sessionApi, type DeviceSession, type SessionEvent, type SessionLimitMode, type EffectivePolicy, type UserSessions,
  type PlatformSessionPolicy, type CompanySessionPolicy, type CompanySessionPolicyResponse,
} from './sessions';
export {
  supportApi, hasSupportContact, telHref, supportMailto, openSupport, OPEN_SUPPORT_EVENT, SUPPORT_LIMITS,
  type SupportContact, type SupportContactInput, type SupportContactSettings,
} from './support';
export { userApi, userPageQueryString, type UserApi, type NewUserInput, type UpdateUserInput, type UserPage, type UserPageQuery } from './users';
export { ApiError } from './http';
export { USE_HTTP, API_BASE } from './client';
export { privacyApi, confirmsName, type CompanyErasure } from './privacy';
