import { describe, it, expect } from 'vitest';

import { employeeCourseStart, getEmployee, summarizeEmployee, summaryOf } from './employees';
import { makeCourse, makeEmployee, isoDaysFromNow } from '@/test/fixtures';

const NOW = new Date();

// Status runs on the employee's own schedule; the course default is deliberately far off.
const COURSE_DEFAULT = isoDaysFromNow(-365);

function paceFor(completed: number, programStartDate: string): string {
  const course = makeCourse({ sectionCount: 4, startDate: COURSE_DEFAULT });
  const emp = makeEmployee({ programStartDate, completedByCourseSlug: { [course.slug]: completed } });
  return summarizeEmployee(emp, [course]).perCourse[0].pace;
}

describe('deriveCourseProgress (via summarizeEmployee)', () => {
  it('is "complete" when every section is done', () => {
    expect(paceFor(4, isoDaysFromNow(-30))).toBe('complete');
  });

  it('is "behind" when a released lesson is overdue', () => {
    expect(paceFor(0, isoDaysFromNow(-30))).toBe('behind');
  });

  it('is "locked" when the course has not started', () => {
    expect(paceFor(0, isoDaysFromNow(10))).toBe('locked');
  });

  it('is "not-started" when unlocked but nothing done yet', () => {
    expect(paceFor(0, isoDaysFromNow(-3))).toBe('not-started');
  });

  it('is "on-pace" when progressing without overdue lessons', () => {
    expect(paceFor(1, isoDaysFromNow(-3))).toBe('on-pace');
  });
});

describe('summarizeEmployee', () => {
  it('computes overall percent across courses', () => {
    const course = makeCourse({ sectionCount: 4, startDate: COURSE_DEFAULT });
    const emp = makeEmployee({ programStartDate: isoDaysFromNow(-3), completedByCourseSlug: { [course.slug]: 2 } });
    const summary = summarizeEmployee(emp, [course]);
    expect(summary.overallPercent).toBe(50);
    expect(summary.status).toBe('on-pace');
  });

  it('marks fully-complete employees as completed-all', () => {
    const course = makeCourse({ sectionCount: 2, startDate: isoDaysFromNow(-30) });
    const emp = makeEmployee({ completedByCourseSlug: { [course.slug]: 2 } });
    expect(summarizeEmployee(emp, [course]).status).toBe('completed-all');
  });

  it('flags overdue employees as at-risk', () => {
    const course = makeCourse({ sectionCount: 4, startDate: isoDaysFromNow(-3) });
    const emp = makeEmployee({ programStartDate: isoDaysFromNow(-30), completedByCourseSlug: { [course.slug]: 0 } });
    const summary = summarizeEmployee(emp, [course]);
    expect(summary.status).toBe('at-risk');
    expect(summary.totalOverdue).toBeGreaterThan(0);
  });
});

describe('employee schedule', () => {
  it('uses the server’s series start dates, with a missing series not open yet', () => {
    const emp = { joinedAt: '2026-01-01', programStartDate: '2026-03-02', seriesStarts: { a: '2026-03-02', b: '2026-03-20' } };
    expect(employeeCourseStart(emp, { slug: 'a', phase: 1 })).toBe('2026-03-02');
    expect(employeeCourseStart(emp, { slug: 'b', phase: 2 })).toBe('2026-03-20');
    expect(employeeCourseStart(emp, { slug: 'c', phase: 3 })).toBeNull();
  });

  it('marks a series that has not opened as locked, with nothing overdue', () => {
    const course = makeCourse({ sectionCount: 4, startDate: isoDaysFromNow(-90) });
    const emp = makeEmployee({ programStartDate: isoDaysFromNow(-60), completedByCourseSlug: { [course.slug]: 0 } });
    const summary = summarizeEmployee({ ...emp, seriesStarts: {} }, [course]);
    expect(summary.perCourse[0].pace).toBe('locked');
    expect(summary.totalOverdue).toBe(0);
  });

  it('without server dates starts each phase a week after the previous one, from the program start', () => {
    const emp = { joinedAt: '2026-01-01', programStartDate: '2026-03-02' };
    expect(employeeCourseStart(emp, { slug: 'a', phase: 1 })).toBe('2026-03-02');
    expect(employeeCourseStart(emp, { slug: 'c', phase: 3 })).toBe('2026-03-16');
  });

  it('falls back to the join date when HR has not set a program start', () => {
    expect(employeeCourseStart({ joinedAt: '2026-01-01' }, { slug: 'b', phase: 2 })).toBe('2026-01-08');
  });

  it('ignores the course default schedule: a new starter is not overdue on an old course', () => {
    const course = makeCourse({ sectionCount: 4, startDate: isoDaysFromNow(-90) });
    const emp = makeEmployee({ programStartDate: isoDaysFromNow(0), completedByCourseSlug: { [course.slug]: 0 } });
    const summary = summarizeEmployee(emp, [course]);
    expect(summary.totalOverdue).toBe(0);
    expect(summary.status).toBe('on-pace');
  });
});

describe('summaryOf', () => {
  it('uses the backend’s standing when the roster carries it', () => {
    const course = makeCourse({ sectionCount: 4, startDate: isoDaysFromNow(-30) });
    const emp = { ...makeEmployee({ completedByCourseSlug: {} }), summary: { overallPercent: 80, totalOverdue: 0, status: 'on-pace' as const } };
    expect(summaryOf(emp, [course])).toMatchObject({ overallPercent: 80, totalOverdue: 0, status: 'on-pace', perCourse: [] });
  });

  it('computes the standing when the backend didn’t send one', () => {
    const course = makeCourse({ sectionCount: 4, startDate: isoDaysFromNow(-3) });
    const emp = makeEmployee({ programStartDate: isoDaysFromNow(-30), completedByCourseSlug: { [course.slug]: 0 } });
    expect(summaryOf(emp, [course]).status).toBe('at-risk');
  });

  it('getEmployee finds by id', () => {
    const a = makeEmployee({ id: 'a' });
    const b = makeEmployee({ id: 'b', department: 'Sales' });
    expect(getEmployee('b', [a, b])?.department).toBe('Sales');
    expect(getEmployee('missing', [a, b])).toBeUndefined();
  });
});
