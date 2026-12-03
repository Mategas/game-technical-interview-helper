import type { AnswerMode } from '../grading/grade';
import type { Seniority } from '../schema/pack';
import type { Pacing, RunLength } from '../run/types';

/** Spaced-repetition state of one question. */
export interface Card {
  /** Leitner box: 0 (still learning) to 5 (known for a month). */
  box: number;
  /** Local day (YYYY-MM-DD) the question is next due for review. */
  due: string;
  /** Times answered, and answered right. */
  seen: number;
  correct: number;
  /** Score of the last answer, 0..1. */
  last: number;
  /** Local day of the last answer. */
  lastDay: string;
  /** Kept so mastery can be worked out without loading the question. */
  topics: string[];
  difficulty: number;
}

/** One finished run, for the history and the achievements. */
export interface RunSummary {
  /** The run's start time: unique per run. */
  id: string;
  endedAt: string;
  outcome: 'offer' | 'cleared' | 'rejected' | 'withdrew';
  classId: string;
  secondaryClassId?: string;
  seniority: Seniority;
  mode: AnswerMode;
  pacing: Pacing;
  length: RunLength;
  seed: number;
  packId?: string;
  packTitle?: string;
  answered: number;
  correct: number;
  xp: number;
  bestStreak: number;
  floors: number;
  /** Composure left at the end. */
  composure: number;
  panel?: { ai: boolean; convinced: number; of: number };
}

/** Something worth telling the player about, tagged with the run or study session it came from. */
export type ProgressEvent = { at: string; session?: string } & (
  | { kind: 'xp'; amount: number }
  | { kind: 'level'; level: number }
  | { kind: 'rank'; topic: string; from: number; rank: number }
  | { kind: 'achievement'; id: string }
);

export interface Progress {
  version: 1;
  /** Lifetime XP: runs plus study. */
  xp: number;
  /** Question id → card. */
  cards: Record<string, Card>;
  /** Achievement id → when it was unlocked (ISO time). */
  achievements: Record<string, string>;
  /** Finished runs, newest first. */
  runs: RunSummary[];
  /** Days in a row with at least one answer. */
  days: { last: string | null; streak: number; best: number };
  totals: {
    answered: number;
    correct: number;
    /** Questions answered right when they were due (spaced reviews). */
    reviews: number;
    /** Questions answered right in your own words (written or spoken). */
    recalled: number;
  };
  /** Recent events, newest last. */
  events: ProgressEvent[];
}

/** One answered question, as the progress tracker sees it. */
export interface AnswerInput {
  questionId: string;
  topics: string[];
  difficulty: number;
  correct: boolean;
  score: number;
  /** Answered from memory (written, spoken or typed in), not picked from options. */
  recall: boolean;
}
