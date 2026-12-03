import type { Card } from './types';

/**
 * Spaced repetition, Leitner style. A right answer moves a question up a box, and each box
 * waits longer before the question comes back. A wrong answer drops it two boxes and makes it
 * due again today. Answering early (before it is due) doesn't move it: spacing is the point.
 */

/** Days until the next review, by box. */
export const BOX_DAYS = [0, 1, 3, 7, 14, 30] as const;
export const MAX_BOX = 5;
/**
 * Picking the right option shows you recognise the answer; explaining it shows you know it.
 * Recognition alone moves a question up to this box, no further.
 */
export const CHOICE_MAX_BOX = 3;
/** A partly right answer (score at least this) only drops one box. */
export const PARTIAL_SCORE = 0.5;

const pad = (n: number) => String(n).padStart(2, '0');

/** Local calendar day, YYYY-MM-DD (so "due tomorrow" means the player's tomorrow). */
export function dayOf(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  // Noon avoids daylight-saving edges.
  return new Date(y!, (m ?? 1) - 1, d ?? 1, 12);
}

export function addDays(day: string, n: number): string {
  const d = parseDay(day);
  d.setDate(d.getDate() + n);
  return dayOf(d);
}

/** Whole days from `a` to `b` (negative if b is earlier). */
export function daysBetween(a: string, b: string): number {
  return Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86_400_000);
}

export function isDue(card: Card, today: string): boolean {
  return card.due <= today;
}

/** How well a question is known, 0..1, from its box. */
export function strength(card: Card | undefined): number {
  return card ? card.box / MAX_BOX : 0;
}

export interface ReviewOutcome {
  card: Card;
  /** The question was new or due, so this answer counted for spacing. */
  due: boolean;
  /** It was seen before and due: a real spaced review. */
  review: boolean;
}

/** The card after one answer. */
export function reviewCard(
  prev: Card | undefined,
  q: { topics: string[]; difficulty: number },
  answer: { correct: boolean; score: number; recall: boolean },
  today: string,
): ReviewOutcome {
  const due = !prev || isDue(prev, today);
  let box = prev?.box ?? 0;
  let next = prev?.due ?? today;
  if (answer.correct) {
    if (due) {
      const cap = answer.recall ? MAX_BOX : CHOICE_MAX_BOX;
      if (box < cap) box++;
      next = addDays(today, BOX_DAYS[box]!);
    }
  } else if (answer.score >= PARTIAL_SCORE) {
    box = Math.max(0, box - 1);
    next = addDays(today, 1);
  } else {
    box = Math.max(0, box - 2);
    next = today;
  }
  return {
    card: {
      box,
      due: next,
      seen: (prev?.seen ?? 0) + 1,
      correct: (prev?.correct ?? 0) + (answer.correct ? 1 : 0),
      last: answer.score,
      lastDay: today,
      topics: q.topics,
      difficulty: q.difficulty,
    },
    due,
    review: Boolean(prev) && due && answer.correct,
  };
}

/**
 * How much more (or less) likely a question is to be drawn: due questions first, then new
 * ones, and questions you already know well come up less.
 */
export function reviewWeight(card: Card | undefined, today: string): number {
  if (!card) return 1.5;
  if (isDue(card, today)) return card.box === 0 ? 4 : 3;
  return card.box >= CHOICE_MAX_BOX ? 0.4 : 0.7;
}
