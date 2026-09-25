import { COURSES, buildSectionViews, type Course, type SectionStatus } from './courses';

/**
 * Employee roster + per-course progress.
 *
 * Stored as `completedThrough` (count of consecutive completed sections
 * from index 0) keyed by course slug. Status (on-pace / at-risk / overdue)
 * is derived against the course's drip schedule at render time.
 *
 * Pure data, no function refs — safe to pass across the RSC boundary.
 */

export interface EmployeeRecord {
  id: string;
  fullName: string;
  email: string;
  department: string;
  /** Owning company (present when the backend returns multi-tenant data). */
  companyId?: string;
  companyName?: string;
  joinedAt: string; // ISO date
  /** HR-set start of the employee's release schedule (ISO date); falls back to joinedAt. */
  programStartDate?: string;
  /** Section count completed per course slug. */
  completedByCourseSlug: Record<string, number>;
  /** Account status — separate from learning-progress pace (on-pace/at-risk/etc). */
  status?: 'ACTIVE' | 'PENDING' | 'INACTIVE';
  /** ISO timestamp of the last sign-in, if any. */
  lastLogin?: string | null;
  /** True for a self-registered account still waiting on HR/Admin approval. */
  awaitingApproval?: boolean;
  /** ISO timestamp the account was created — used for "requested Xh ago" on access requests. */
  createdAt?: string;
}

export const EMPLOYEES: EmployeeRecord[] = [
  {
    id: 'emp-001',
    fullName: 'Sarah Johnson',
    email: 'sarah.johnson@company.com',
    department: 'Engineering',
    joinedAt: '2025-08-12',
    completedByCourseSlug: {
      'self-awareness-foundation':    8,
      'personal-productivity-habits': 6,
      'communication-interpersonal':  4,
      'leadership-management':        2,
    },
  },
  {
    id: 'emp-002',
    fullName: 'Mike Perera',
    email: 'mike.perera@company.com',
    department: 'Operations',
    joinedAt: '2025-09-01',
    completedByCourseSlug: {
      'self-awareness-foundation':    8,
      'personal-productivity-habits': 4,
      'communication-interpersonal':  3,
      'leadership-management':        2,
    },
  },
  {
    id: 'emp-003',
    fullName: 'Lisa Fernando',
    email: 'lisa.fernando@company.com',
    department: 'Engineering',
    joinedAt: '2025-11-03',
    completedByCourseSlug: {
      'self-awareness-foundation':    7,
      'personal-productivity-habits': 2, // behind
      'communication-interpersonal':  1,
      'leadership-management':        0,
    },
  },
  {
    id: 'emp-004',
    fullName: 'James Silva',
    email: 'james.silva@company.com',
    department: 'Marketing',
    joinedAt: '2025-10-21',
    completedByCourseSlug: {
      'self-awareness-foundation':    5, // behind
      'personal-productivity-habits': 1,
      'communication-interpersonal':  0,
      'leadership-management':        0,
    },
  },
  {
    id: 'emp-005',
    fullName: 'Priya Karunarathna',
    email: 'priya.karunarathna@company.com',
    department: 'Finance',
    joinedAt: '2025-07-15',
    completedByCourseSlug: {
      'self-awareness-foundation':    8,
      'personal-productivity-habits': 5,
      'communication-interpersonal':  3,
      'leadership-management':        2,
    },
  },
  {
    id: 'emp-006',
    fullName: 'Nimal Bandara',
    email: 'nimal.bandara@company.com',
    department: 'Operations',
    joinedAt: '2025-11-20',
    completedByCourseSlug: {
      'self-awareness-foundation':    6,
      'personal-productivity-habits': 3,
      'communication-interpersonal':  2,
      'leadership-management':        1,
    },
  },
  {
    id: 'emp-007',
    fullName: 'Saman Wickrama',
    email: 'saman.wickrama@company.com',
    department: 'Sales',
    joinedAt: '2026-01-05',
    completedByCourseSlug: {
      'self-awareness-foundation':    4,
      'personal-productivity-habits': 0,
      'communication-interpersonal':  0,
      'leadership-management':        0,
    },
  },
  {
    id: 'emp-008',
    fullName: 'Ravindu Jayasinghe',
    email: 'ravindu.jayasinghe@company.com',
    department: 'Engineering',
    joinedAt: '2025-12-12',
    completedByCourseSlug: {
      'self-awareness-foundation':    8,
      'personal-productivity-habits': 8,
      'communication-interpersonal':  5,
      'leadership-management':        3,
    },
  },
  {
    id: 'emp-009',
    fullName: 'Dilani Senanayake',
    email: 'dilani.senanayake@company.com',
    department: 'HR',
    joinedAt: '2025-10-08',
    completedByCourseSlug: {
      'self-awareness-foundation':    8,
      'personal-productivity-habits': 5,
      'communication-interpersonal':  4,
      'leadership-management':        2,
    },
  },
  {
    id: 'emp-010',
    fullName: 'Kasun Wijesinghe',
    email: 'kasun.wijesinghe@company.com',
    department: 'Sales',
    joinedAt: '2026-02-18',
    completedByCourseSlug: {
      'self-awareness-foundation':    3, // started late
      'personal-productivity-habits': 0,
      'communication-interpersonal':  0,
      'leadership-management':        0,
    },
  },
];

// ─── Derived helpers ─────────────────────────────────────────────────────────

export interface EmployeeCourseProgress {
  courseSlug: string;
  courseTitle: string;
  completed: number;
  total: number;
  percent: number;
  overdueCount: number;
  /** Status used for the "on pace" indicator: behind if any section is overdue. */
  pace: 'on-pace' | 'behind' | 'not-started' | 'complete' | 'locked';
}

/**
 * When this employee's release schedule for {@code course} starts: their program start
 * (else join date) plus one week per phase after the first. The same anchor the backend
 * uses to unlock lessons and send overdue notifications and emails (DripCalculator).
 */
export function employeeCourseStart(employee: Pick<EmployeeRecord, 'programStartDate' | 'joinedAt'>, course: Pick<Course, 'phase'>): string {
  const base = employee.programStartDate ?? employee.joinedAt;
  const [y, m, d] = base.slice(0, 10).split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 1, d + (course.phase - 1) * 7));
  return start.toISOString().slice(0, 10);
}

function deriveCourseProgress(employee: EmployeeRecord, course: Course, now: Date): EmployeeCourseProgress {
  const completed = employee.completedByCourseSlug[course.slug] ?? 0;
  const total = course.sections.length;
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
  // Status is derived against the employee's own release schedule. A section counts
  // as overdue only when its deadline has passed AND the employee hasn't reached
  // it yet — so keeping up with the releases reads as on-pace.
  const views = buildSectionViews(course, now, { startDate: employeeCourseStart(employee, course) });
  const overdueCount = views.filter((v, idx) => v.status === 'overdue' && idx >= completed).length;
  const reachedIdx = completed;
  const reachedStatus: SectionStatus | undefined = views[reachedIdx]?.status;

  let pace: EmployeeCourseProgress['pace'];
  if (completed === total) pace = 'complete';
  else if (overdueCount > 0) pace = 'behind';
  else if (completed === 0 && reachedStatus === 'locked') pace = 'locked';
  else if (completed === 0) pace = 'not-started';
  else pace = 'on-pace';

  return {
    courseSlug: course.slug,
    courseTitle: course.title,
    completed,
    total,
    percent,
    overdueCount,
    pace,
  };
}

export interface EmployeeSummary {
  employee: EmployeeRecord;
  perCourse: EmployeeCourseProgress[];
  overallPercent: number;
  totalOverdue: number;
  /** 'on-pace' | 'behind' summary used for at-risk lists. */
  status: 'on-pace' | 'at-risk' | 'completed-all';
}

export function summarizeEmployee(employee: EmployeeRecord, courses: Course[] = COURSES, now: Date = new Date()): EmployeeSummary {
  const perCourse = courses.map((course) => deriveCourseProgress(employee, course, now));
  const completedSum = perCourse.reduce((sum, c) => sum + c.completed, 0);
  const totalSum     = perCourse.reduce((sum, c) => sum + c.total, 0);
  const overallPercent = totalSum === 0 ? 0 : Math.round((completedSum / totalSum) * 100);
  const totalOverdue = perCourse.reduce((sum, c) => sum + c.overdueCount, 0);

  let status: EmployeeSummary['status'];
  if (perCourse.every((c) => c.pace === 'complete')) status = 'completed-all';
  else if (totalOverdue > 0) status = 'at-risk';
  else status = 'on-pace';

  return { employee, perCourse, overallPercent, totalOverdue, status };
}

export function getEmployee(id: string, employees: EmployeeRecord[] = EMPLOYEES): EmployeeRecord | undefined {
  return employees.find((e) => e.id === id);
}

export interface OrgRollup {
  totalEmployees: number;
  onPaceCount: number;
  atRiskCount: number;
  completedAllCount: number;
  averageProgress: number;
  totalOverdueSections: number;
}

export function rollupOrg(employees: EmployeeRecord[] = EMPLOYEES, courses: Course[] = COURSES): OrgRollup {
  const summaries = employees.map((emp) => summarizeEmployee(emp, courses));
  const onPace      = summaries.filter((s) => s.status === 'on-pace').length;
  const atRisk      = summaries.filter((s) => s.status === 'at-risk').length;
  const completed   = summaries.filter((s) => s.status === 'completed-all').length;
  const avg         = summaries.length === 0
    ? 0
    : Math.round(summaries.reduce((sum, s) => sum + s.overallPercent, 0) / summaries.length);
  const overdueSum  = summaries.reduce((sum, s) => sum + s.totalOverdue, 0);

  return {
    totalEmployees:         employees.length,
    onPaceCount:            onPace,
    atRiskCount:            atRisk,
    completedAllCount:      completed,
    averageProgress:        avg,
    totalOverdueSections:   overdueSum,
  };
}

export interface CourseRollup {
  course: Course;
  enrolled: number;
  completed: number;
  inProgress: number;
  notStarted: number;
  atRiskCount: number;
  averagePercent: number;
}

export function rollupCourse(course: Course, employees: EmployeeRecord[] = EMPLOYEES, courses: Course[] = COURSES): CourseRollup {
  const summaries = employees.map((emp) => summarizeEmployee(emp, courses));
  let completed = 0;
  let inProgress = 0;
  let notStarted = 0;
  let atRiskCount = 0;
  let percentSum = 0;
  for (const summary of summaries) {
    const slot = summary.perCourse.find((c) => c.courseSlug === course.slug);
    if (!slot) continue;
    percentSum += slot.percent;
    if (slot.pace === 'complete') completed++;
    else if (slot.pace === 'behind') { inProgress++; atRiskCount++; }
    else if (slot.pace === 'not-started' || slot.pace === 'locked') notStarted++;
    else inProgress++;
  }
  return {
    course,
    enrolled: summaries.length,
    completed,
    inProgress,
    notStarted,
    atRiskCount,
    averagePercent: summaries.length === 0 ? 0 : Math.round(percentSum / summaries.length),
  };
}

export interface LessonTeamStatus {
  /** 1-based lesson number and title. */
  id: number;
  title: string;
  /** Employees who have finished this lesson. */
  done: number;
  /** Employees for whom this lesson is past its deadline and not finished. */
  overdue: number;
  /** Employees for whom this lesson hasn't been released yet. */
  notReleased: number;
  total: number;
}

/**
 * Where the team stands on each lesson of {@code course}, with every employee measured
 * on their own release schedule (see {@link employeeCourseStart}).
 */
export function lessonTeamStatus(course: Course, employees: EmployeeRecord[], now: Date = new Date()): LessonTeamStatus[] {
  const rows: LessonTeamStatus[] = course.sections.map((s, idx) => ({
    id: idx + 1, title: s.title, done: 0, overdue: 0, notReleased: 0, total: employees.length,
  }));
  for (const employee of employees) {
    const completed = employee.completedByCourseSlug[course.slug] ?? 0;
    const views = buildSectionViews(course, now, { startDate: employeeCourseStart(employee, course) });
    views.forEach((v, idx) => {
      if (idx < completed) rows[idx].done++;
      else if (v.status === 'overdue') rows[idx].overdue++;
      else if (v.status === 'locked') rows[idx].notReleased++;
    });
  }
  return rows;
}
