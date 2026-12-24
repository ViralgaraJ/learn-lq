import { describe, expect, it } from 'vitest';
import { rowBadge, seriesStartLine } from './CoursePage';
import { needsSelectAllHint } from './QuizPanel';

describe('rowBadge (E4)', () => {
  it('a locked lesson with a quiz says Locked, not Quiz', () => {
    expect(rowBadge({ done: false, effective: 'locked', quiz: {} }).label).toBe('Locked · Quiz');
    expect(rowBadge({ done: false, effective: 'locked' }).label).toBe('Locked');
  });
  it('an open lesson still waiting on its quiz says Quiz', () => {
    expect(rowBadge({ done: false, effective: 'quiz-required', quiz: {} }).label).toBe('Quiz');
  });
});

describe('seriesStartLine (E8)', () => {
  const now = new Date(2026, 11, 24, 10);
  it('a past start reads "Started on"', () => {
    expect(seriesStartLine('2026-11-02', now)).toBe('Started on Monday, November 2, 2026');
  });
  it('a start still ahead reads "Starts on"', () => {
    expect(seriesStartLine('2027-01-04', now)).toBe('Starts on Monday, January 4, 2027');
  });
  it('today has started', () => {
    expect(seriesStartLine('2026-12-24', now)).toMatch(/^Started on/);
  });
});

describe('needsSelectAllHint (E6)', () => {
  it('does not repeat "(select all)" when the question already says it', () => {
    expect(needsSelectAllHint('Which of these apply? (Select all that apply)')).toBe(false);
    expect(needsSelectAllHint('Which of these apply?')).toBe(true);
  });
});
