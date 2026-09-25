import { describe, it, expect } from 'vitest';

import { employeeCourseStart, lessonTeamStatus, summarizeEmployee, rollupOrg, rollupCourse, getEmployee } from './employees';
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
  it('starts each phase a week after the previous one, from the program start', () => {
    const emp = { joinedAt: '2026-01-01', programStartDate: '2026-03-02' };
    expect(employeeCourseStart(emp, { phase: 1 })).toBe('2026-03-02');
    expect(employeeCourseStart(emp, { phase: 3 })).toBe('2026-03-16');
  });

  it('falls back to the join date when HR has not set a program start', () => {
    expect(employeeCourseStart({ joinedAt: '2026-01-01' }, { phase: 2 })).toBe('2026-01-08');
  });

  it('ignores the course default schedule: a new starter is not overdue on an old course', () => {
    const course = makeCourse({ sectionCount: 4, startDate: isoDaysFromNow(-90) });
    const emp = makeEmployee({ programStartDate: isoDaysFromNow(0), completedByCourseSlug: { [course.slug]: 0 } });
    const summary = summarizeEmployee(emp, [course]);
    expect(summary.totalOverdue).toBe(0);
    expect(summary.status).toBe('on-pace');
  });
});

describe('rollups', () => {
  const course = makeCourse({ sectionCount: 4, startDate: isoDaysFromNow(-30) });
  const onPace = makeEmployee({ id: 'a', completedByCourseSlug: { [course.slug]: 4 } });   // complete
  const behind = makeEmployee({ id: 'b', department: 'Sales', completedByCourseSlug: { [course.slug]: 0 } }); // at-risk

  it('rollupOrg counts statuses and averages progress', () => {
    const org = rollupOrg([onPace, behind], [course]);
    expect(org.totalEmployees).toBe(2);
    expect(org.completedAllCount).toBe(1);
    expect(org.atRiskCount).toBe(1);
    expect(org.totalOverdueSections).toBeGreaterThan(0);
  });

  it('rollupCourse splits the enrolment funnel', () => {
    const roll = rollupCourse(course, [onPace, behind], [course]);
    expect(roll.enrolled).toBe(2);
    expect(roll.completed).toBe(1);
    expect(roll.completed + roll.inProgress + roll.notStarted).toBe(2);
    expect(roll.atRiskCount).toBe(1);
  });

  it('getEmployee finds by id', () => {
    expect(getEmployee('b', [onPace, behind])?.department).toBe('Sales');
    expect(getEmployee('missing', [onPace, behind])).toBeUndefined();
  });
});

describe('lessonTeamStatus', () => {
  it('counts each lesson per employee on their own schedule', () => {
    const course = makeCourse({ sectionCount: 4, startDate: isoDaysFromNow(-365) });
    const late = makeEmployee({ id: 'late', programStartDate: isoDaysFromNow(-30), completedByCourseSlug: { [course.slug]: 1 } });
    const fresh = makeEmployee({ id: 'fresh', programStartDate: isoDaysFromNow(0), completedByCourseSlug: { [course.slug]: 0 } });
    const rows = lessonTeamStatus(course, [late, fresh]);
    expect(rows[0]).toMatchObject({ id: 1, done: 1, overdue: 0, total: 2 });
    expect(rows[1]).toMatchObject({ done: 0, overdue: 1 }); // only the employee who started a month ago
    expect(rows[3].notReleased).toBe(1); // lesson 4 isn't out yet for the new starter
  });
});
