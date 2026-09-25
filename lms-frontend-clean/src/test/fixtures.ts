import type { Course, CourseSection } from '@/data/courses';
import type { EmployeeRecord } from '@/data/employees';

const DAY = 24 * 60 * 60 * 1000;

/** ISO date `days` from `now` (negative = past). */
export function isoDaysFromNow(days: number, now: Date = new Date()): string {
  return new Date(now.getTime() + days * DAY).toISOString().slice(0, 10);
}

export function makeCourse(overrides: Partial<Course> & { sectionCount?: number; startDate?: string } = {}): Course {
  const sectionCount = overrides.sectionCount ?? 4;
  const sections: CourseSection[] =
    overrides.sections ??
    Array.from({ length: sectionCount }, (_, i) => ({
      id: i + 1,
      title: `Lesson ${i + 1}`,
      duration: '10 min',
      completed: false,
    }));
  return {
    slug: overrides.slug ?? 'course-1',
    phase: overrides.phase ?? 1,
    title: overrides.title ?? 'Course One',
    subtitle: overrides.subtitle ?? 'sub',
    totalDuration: overrides.totalDuration ?? '1h',
    level: overrides.level ?? 'Foundational',
    presenterIds: overrides.presenterIds ?? [],
    sections,
    schedule: overrides.schedule ?? {
      startDate: overrides.startDate ?? isoDaysFromNow(-30), // started a month ago
      videosPerRelease: 2,
      releaseIntervalDays: 7,
    },
  };
}

export function makeEmployee(overrides: Partial<EmployeeRecord> = {}): EmployeeRecord {
  return {
    id: overrides.id ?? 'emp-1',
    fullName: overrides.fullName ?? 'Test Person',
    email: overrides.email ?? 'test@x.com',
    department: overrides.department ?? 'Engineering',
    joinedAt: overrides.joinedAt ?? '2025-01-01',
    programStartDate: overrides.programStartDate,
    completedByCourseSlug: overrides.completedByCourseSlug ?? {},
    companyId: overrides.companyId,
    companyName: overrides.companyName,
  };
}
