import { describe, it, expect } from 'vitest';

import { buildSectionViews, getSectionTiming, getCourseProgress, summarizeCourseStatus } from './courses';
import { makeCourse, isoDaysFromNow } from '@/test/fixtures';

const NOW = new Date('2026-06-15T12:00:00Z');

describe('getSectionTiming', () => {
  it('locks sections before their release window', () => {
    const course = makeCourse({ startDate: isoDaysFromNow(10, NOW) }); // starts in the future
    const t = getSectionTiming(course, 0, NOW);
    expect(t.status).toBe('locked');
    expect(t.daysUntilUnlock).toBeGreaterThan(0);
  });

  it('marks a released, incomplete, not-yet-due lesson active', () => {
    const course = makeCourse({ startDate: isoDaysFromNow(-3, NOW) }); // window 0 deadline is +4
    const t = getSectionTiming(course, 0, NOW);
    expect(t.status).toBe('active');
    expect(t.daysUntilDeadline).toBeGreaterThan(0);
  });

  it('marks a past-deadline incomplete lesson overdue', () => {
    const course = makeCourse({ startDate: isoDaysFromNow(-30, NOW) });
    const t = getSectionTiming(course, 0, NOW);
    expect(t.status).toBe('overdue');
    expect(t.daysOverdue).toBeGreaterThan(0);
  });

  it('marks a completed section done regardless of dates', () => {
    const course = makeCourse({ startDate: isoDaysFromNow(-30, NOW) });
    course.sections[0].completed = true;
    expect(getSectionTiming(course, 0, NOW).status).toBe('done');
  });

  it('shifts the window by videosPerRelease', () => {
    const course = makeCourse({ startDate: isoDaysFromNow(-1, NOW), sectionCount: 4 });
    // sections 0,1 share window 0 (unlocked); sections 2,3 unlock a week later → locked.
    expect(getSectionTiming(course, 1, NOW).status).not.toBe('locked');
    expect(getSectionTiming(course, 2, NOW).status).toBe('locked');
  });
});

describe('buildSectionViews', () => {
  it('returns one view per section carrying the index and timing', () => {
    const course = makeCourse({ sectionCount: 3, startDate: isoDaysFromNow(-30, NOW) });
    const views = buildSectionViews(course, NOW);
    expect(views).toHaveLength(3);
    expect(views[0].index).toBe(0);
    expect(views[0]).toHaveProperty('status');
  });

  it('respects a schedule override', () => {
    const course = makeCourse({ startDate: isoDaysFromNow(-30, NOW) });
    const overridden = buildSectionViews(course, NOW, { startDate: isoDaysFromNow(10, NOW) });
    expect(overridden[0].status).toBe('locked');
  });
});

describe('progress aggregations', () => {
  it('getCourseProgress counts completed sections', () => {
    const course = makeCourse({ sectionCount: 4 });
    course.sections[0].completed = true;
    course.sections[1].completed = true;
    expect(getCourseProgress(course)).toEqual({ completed: 2, total: 4, percent: 50 });
  });

  it('summarizeCourseStatus derives a next-lesson badge', () => {
    const course = makeCourse({ startDate: isoDaysFromNow(-30, NOW) });
    const summary = summarizeCourseStatus(course, NOW);
    expect(summary).toHaveProperty('label');
  });
});
