// ============================================================
// LMS Core Types
// ============================================================

export type UserRole = 'ADMIN' | 'HR' | 'EMPLOYEE';
export type UserStatus = 'ACTIVE' | 'INACTIVE' | 'PENDING';
export type OAuthProvider = 'google' | 'microsoft';

export interface User {
  id: string;
  companyId: string;
  companyName?: string;
  email: string;
  fullName: string;
  avatarUrl?: string;
  role: UserRole;
  status: UserStatus;
  oauthProvider?: OAuthProvider;
  department?: string;
  /** A self-registered request still waiting for an admin / HR decision. */
  awaitingApproval?: boolean;
  /** False for accounts that must never be emailed (demo / test). */
  emailEnabled?: boolean;
  /** When the person joined the company (YYYY-MM-DD); not the account creation date. */
  joinedAt?: string;
  /** Employees only: when their first series opens (YYYY-MM-DD). Set by HR. */
  programStartDate?: string;
  lastLogin?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Company {
  id: string;
  name: string;
  domain?: string;
  logoUrl?: string;
  active: boolean;
  createdAt: string;
}

// ─── Course Types ─────────────────────────────────────────────
export type EnrollmentStatus = 'ENROLLED' | 'IN_PROGRESS' | 'COMPLETED' | 'OVERDUE';
export type ContentStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
export type QuizStatus = 'LOCKED' | 'AVAILABLE' | 'PASSED' | 'FAILED';
export type QuizTrigger = 'AFTER_VIDEO' | 'AFTER_SECTION' | 'END_OF_COURSE';
export type QuestionType = 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'MULTIPLE_SELECT';

export interface Course {
  id: string;
  companyId: string;
  createdBy: string;
  title: string;
  description?: string;
  thumbnailUrl?: string;
  videosPerWeek: number;
  isPublished: boolean;
  startDate?: string;
  endDate?: string;
  createdAt: string;
  sections?: Section[];
}

export interface Section {
  id: string;
  courseId: string;
  title: string;
  description?: string;
  position: number;
  videos?: Video[];
}

export interface Video {
  id: string;
  sectionId: string;
  title: string;
  description?: string;
  videoUrl: string;
  durationSeconds?: number;
  position: number;
  unlockWeek: number;
}

export interface Quiz {
  id: string;
  courseId: string;
  videoId?: string;
  sectionId?: string;
  title: string;
  description?: string;
  passingScore: number;
  randomizeQuestions: boolean;
  maxAttempts: number;
  triggerType: QuizTrigger;
  questions?: Question[];
}

export interface Question {
  id: string;
  quizId: string;
  questionText: string;
  questionType: QuestionType;
  explanation?: string;
  position: number;
  options?: QuestionOption[];
}

export interface QuestionOption {
  id: string;
  questionId: string;
  optionText: string;
  isCorrect: boolean;
  position: number;
}

// ─── Progress Types ───────────────────────────────────────────
export interface Enrollment {
  id: string;
  userId: string;
  courseId: string;
  status: EnrollmentStatus;
  enrolledAt: string;
  completedAt?: string;
  course?: Course;
  progress?: CourseProgress;
}

export interface CourseProgress {
  totalVideos: number;
  completedVideos: number;
  percentageComplete: number;
  quizzesPassed: number;
  totalQuizzes: number;
  nextDeadline?: string;
  daysUntilDeadline?: number;
}

export interface VideoProgress {
  id: string;
  userId: string;
  videoId: string;
  enrollmentId: string;
  status: ContentStatus;
  watchPercentage: number;
  lastPositionSeconds: number;
  completedAt?: string;
}

export interface QuizAttempt {
  id: string;
  userId: string;
  quizId: string;
  enrollmentId: string;
  score: number;
  passed: boolean;
  attemptNumber: number;
  startedAt: string;
  completedAt?: string;
}

// ─── Notification Types ───────────────────────────────────────
export type NotificationType =
  | 'WELCOME'
  | 'VIDEO_UNLOCK'
  | 'DEADLINE_WARNING'
  | 'QUIZ_AVAILABLE'
  | 'OVERDUE'
  | 'COMPLETION'
  | 'QUIZ_FAILURE';

export interface Notification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message?: string;
  isRead: boolean;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

// ─── Dashboard / Analytics Types ─────────────────────────────
export interface DashboardStats {
  totalEmployees: number;
  activeCourses: number;
  completionRate: number;
  atRiskEmployees: number;
  recentActivity: ActivityItem[];
}

export interface ActivityItem {
  id: string;
  userId: string;
  userName: string;
  avatarUrl?: string;
  action: string;
  target: string;
  timestamp: string;
}

export interface EmployeeRosterItem {
  user: User;
  enrollments: Enrollment[];
  overallProgress: number;
  isAtRisk: boolean;
  lastActive?: string;
}

// ─── API Response Types ───────────────────────────────────────
export interface ApiResponse<T> {
  data: T;
  message?: string;
  success: boolean;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ApiError {
  message: string;
  code?: string;
  field?: string;
}

// ─── Form Types ───────────────────────────────────────────────
export interface RegisterHRForm {
  fullName: string;
  email: string;
  department?: string;
}

export interface RegisterEmployeeForm {
  fullName: string;
  email: string;
  department?: string;
}

export interface CreateCourseForm {
  title: string;
  description?: string;
  videosPerWeek: number;
  startDate?: string;
  endDate?: string;
}
