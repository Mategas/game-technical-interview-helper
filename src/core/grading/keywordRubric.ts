import type { RubricPoint } from '../schema/question';
import { normaliseText } from './text';

/**
 * Keyword-assisted self-grading (no AI): pre-ticks rubric points whose keywords appear in the
 * player's answer. The player then confirms or adjusts each point honestly.
 */
export function keywordCoverage(answer: string, rubric: readonly RubricPoint[]): boolean[] {
  const text = ` ${normaliseText(answer)} `;
  return rubric.map((point) =>
    point.keywords.some((kw) => {
      const k = normaliseText(kw);
      if (!k) return false;
      // very short keywords (e.g. "3", "ds") must match as whole words
      if (k.length <= 3) return new RegExp(`(^|[^a-z0-9])${escape(k)}([^a-z0-9]|$)`).test(text);
      return text.includes(k);
    }),
  );
}

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Score from the rubric points the player confirmed. */
export function rubricScore(covered: readonly boolean[]): number {
  if (covered.length === 0) return 0;
  return covered.filter(Boolean).length / covered.length;
}

/** A written answer "passes" (counts as a hit) at or above this rubric coverage. */
export const RUBRIC_PASS = 0.6;
