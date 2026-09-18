import { describe, it, expect } from 'vitest';

import { summarizeEmployee, rollupOrg, rollupCourse, getEmployee } from './employees';
import { makeCourse, makeEmployee, isoDaysFromNow } from '@/test/fixtures';

const NOW = new Date();

function paceFor(completed: number, startDate: string): string {
  const course = makeCourse({ sectionCount: 4, startDate });
  const emp = makeEmployee({ completedByCourseSlug: { [course.slug]: completed } });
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
    const course = makeCourse({ sectionCount: 4, startDate: isoDaysFromNow(-3) });
    const emp = makeEmployee({ completedByCourseSlug: { [course.slug]: 2 } });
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
    const course = makeCourse({ sectionCount: 4, startDate: isoDaysFromNow(-30) });
    const emp = makeEmployee({ completedByCourseSlug: { [course.slug]: 0 } });
    const summary = summarizeEmployee(emp, [course]);
    expect(summary.status).toBe('at-risk');
    expect(summary.totalOverdue).toBeGreaterThan(0);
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
