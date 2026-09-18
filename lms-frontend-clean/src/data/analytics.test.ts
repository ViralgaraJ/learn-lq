import { describe, it, expect } from 'vitest';

import { COURSES } from './courses';
import { EMPLOYEES, summarizeEmployee } from './employees';
import { SEED_QUIZZES } from './quizzes';
import {
  courseCompletion, enrollmentFunnel, statusSplit, departmentPerformance,
  progressBuckets, overdueByCourse, topAtRisk, simulateVelocity, simulateQuizStats,
} from './analytics';

const summaries = EMPLOYEES.map((e) => summarizeEmployee(e, COURSES));

describe('analytics aggregations (over the real seed)', () => {
  it('courseCompletion returns one row per course with a 0–100 average', () => {
    const rows = courseCompletion(summaries);
    expect(rows.length).toBe(COURSES.length);
    rows.forEach((r) => expect(r.avg).toBeGreaterThanOrEqual(0));
    rows.forEach((r) => expect(r.avg).toBeLessThanOrEqual(100));
  });

  it('enrollmentFunnel splits every employee into exactly one stage per course', () => {
    enrollmentFunnel(summaries).forEach((r) => {
      expect(r.completed + r.inProgress + r.notStarted).toBe(summaries.length);
    });
  });

  it('statusSplit totals to the workforce size', () => {
    const total = statusSplit(summaries).reduce((sum, s) => sum + s.value, 0);
    expect(total).toBe(summaries.length);
  });

  it('departmentPerformance headcounts total to the workforce size', () => {
    const total = departmentPerformance(summaries).reduce((sum, d) => sum + d.headcount, 0);
    expect(total).toBe(summaries.length);
  });

  it('progressBuckets place every employee in exactly one band', () => {
    const total = progressBuckets(summaries).reduce((sum, b) => sum + b.count, 0);
    expect(total).toBe(summaries.length);
  });

  it('overdueByCourse returns a non-negative count per course', () => {
    const rows = overdueByCourse(summaries);
    expect(rows.length).toBe(COURSES.length);
    rows.forEach((r) => expect(r.overdue).toBeGreaterThanOrEqual(0));
  });

  it('topAtRisk lists only at-risk employees, capped and sorted by overdue desc', () => {
    const rows = topAtRisk(summaries, 3);
    expect(rows.length).toBeLessThanOrEqual(3);
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i - 1].overdue).toBeGreaterThanOrEqual(rows[i].overdue);
    }
  });
});

describe('simulated series (deterministic)', () => {
  it('simulateVelocity yields 8 stable weekly points', () => {
    const now = new Date('2026-06-15T00:00:00Z');
    const a = simulateVelocity(now);
    const b = simulateVelocity(now);
    expect(a).toHaveLength(8);
    expect(a).toEqual(b); // no Math.random → hydration-safe
  });

  it('simulateQuizStats covers every seeded quiz', () => {
    expect(simulateQuizStats()).toHaveLength(SEED_QUIZZES.length);
  });
});
