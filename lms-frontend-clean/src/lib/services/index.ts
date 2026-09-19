/**
 * Backend service layer. Import services from '@/lib/services'. Every adapter
 * talks to Spring Boot through the same-origin BFF proxy (/api/backend); there
 * is no localStorage fallback. Server Components use '@/lib/server/api' instead.
 */
export { quizApi, type QuizApi } from './quizzes';
export { accountApi, type AcceptInviteResult } from './account';
export { companyApi, type CompanyApi, type NewCompanyInput, type UpdateCompanyInput } from './companies';
export { analyticsApi, type AnalyticsScope } from './analytics';
export { scheduleApi, readProgramStartDate, type ScheduleApi } from './schedules';
export { progressApi, type ProgressApi } from './progress';
export { departmentApi, readDepartments, type DepartmentApi } from './departments';
export { employeeApi, type EmployeeApi, type NewEmployeeInput, type BulkImportResult, type BulkImportRowResult } from './employees';
export { notificationApi, type NotificationApi } from './notifications';
export { courseApi, type CourseApi, type CompanySectionConfig } from './courses';
export { presenterApi, type PresenterApi } from './presenters';
export { userApi, type UserApi, type NewUserInput, type UpdateUserInput } from './users';
export { ApiError } from './http';
export { USE_HTTP, API_BASE } from './client';
