/**
 * Quiz domain — demo-facing DTOs keyed to the slug/section model the frontend
 * uses today. These are the exact shapes sent/received over the wire, so the
 * Spring Boot backend should mirror them (see docs/api-contract.md).
 *
 * Named `QuizDef` (not `Quiz`) to avoid colliding with the normalized
 * `Quiz` reference type in src/types/index.ts.
 */

export type QuizQuestionType = 'single' | 'multi' | 'truefalse';

export interface QuizOption {
  id: string;
  text: string;
  correct: boolean;
}

export interface QuizQuestion {
  id: string;
  text: string;
  type: QuizQuestionType;
  options: QuizOption[];
}

export interface QuizDef {
  id: string;
  /** Course this quiz belongs to. */
  courseSlug: string;
  /** The lesson (CourseSection.id) AFTER which this quiz appears. */
  sectionId: number;
  title: string;
  /** Overall pass threshold, 0–100. Employee passes if score% >= this. */
  passingScorePct: number;
  questions: QuizQuestion[];
}

export type QuizInput = Omit<QuizDef, 'id'>;

/** One graded attempt by an employee. */
export interface AttemptRecord {
  quizId: string;
  scorePct: number;
  passed: boolean;
  /** ISO timestamp. */
  at: string;
}

/** Per-user, per-course progress overlay (video completion + quiz results). */
export interface CourseUserProgress {
  userId: string;
  courseSlug: string;
  /** sectionId -> video finished. */
  videoCompleted: Record<number, boolean>;
  /** quizId -> passed at least once. */
  quizPassed: Record<string, boolean>;
  /** quizId -> attempt history. */
  attempts: Record<string, AttemptRecord[]>;
}

/** HR-set program start date for an employee (ISO yyyy-mm-dd). */
export interface EmployeeSchedule {
  employeeId: string;
  programStartDate: string;
  /**
   * When each series open to the employee started (ISO date), by slug. A series missing from
   * it opens once the one before it is finished. Sent by the server for one employee.
   */
  seriesStarts?: Record<string, string>;
  /** False when HR hasn't set a start and the join date stands in for it. */
  hrSet?: boolean;
}

// ─── Seed quizzes (feed the localStorage adapter; ignored by the HTTP adapter) ──

export const SEED_QUIZZES: QuizDef[] = [
  {
    id: 'quiz-saf-2',
    courseSlug: 'self-awareness-foundation',
    sectionId: 2,
    title: 'Growth Mindset Check',
    passingScorePct: 67,
    questions: [
      {
        id: 'q1',
        text: 'A growth mindset means believing that…',
        type: 'single',
        options: [
          { id: 'o1', text: 'Abilities can be developed through effort', correct: true },
          { id: 'o2', text: 'Talent is fixed at birth', correct: false },
          { id: 'o3', text: 'Feedback should be avoided', correct: false },
        ],
      },
      {
        id: 'q2',
        text: 'Which are signs of a fixed mindset? (select all)',
        type: 'multi',
        options: [
          { id: 'o1', text: 'Avoiding challenges', correct: true },
          { id: 'o2', text: 'Giving up easily', correct: true },
          { id: 'o3', text: 'Seeking feedback to improve', correct: false },
        ],
      },
      {
        id: 'q3',
        text: 'Effort is a path to mastery.',
        type: 'truefalse',
        options: [
          { id: 'o1', text: 'True', correct: true },
          { id: 'o2', text: 'False', correct: false },
        ],
      },
    ],
  },
  {
    id: 'quiz-lead-1',
    courseSlug: 'leadership-management',
    sectionId: 1,
    title: 'Staff to Leader',
    passingScorePct: 50,
    questions: [
      {
        id: 'q1',
        text: 'The biggest shift moving from staff to leader is…',
        type: 'single',
        options: [
          { id: 'o1', text: 'Delivering through others, not just yourself', correct: true },
          { id: 'o2', text: 'Doing more individual work', correct: false },
        ],
      },
      {
        id: 'q2',
        text: 'Good leaders delegate outcomes, not just tasks.',
        type: 'truefalse',
        options: [
          { id: 'o1', text: 'True', correct: true },
          { id: 'o2', text: 'False', correct: false },
        ],
      },
    ],
  },
];
