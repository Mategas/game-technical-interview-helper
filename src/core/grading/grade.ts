import type { LeafQuestion } from '../schema/question';
import { compactText, levenshtein } from './text';
import { RUBRIC_PASS, rubricScore } from './keywordRubric';

export type AnswerMode = 'choice' | 'written' | 'spoken';

export const ANSWER_MODES: { id: AnswerMode; name: string; multiplier: number; desc: string }[] = [
  { id: 'choice', name: 'Choice', multiplier: 1, desc: 'Options are shown. Tests recognition.' },
  {
    id: 'written',
    name: 'Written',
    multiplier: 1.5,
    desc: 'Type your answer, like in a real interview. Tests recall.',
  },
  {
    id: 'spoken',
    name: 'Spoken',
    multiplier: 2,
    desc: 'Say your answer out loud. Closest to the real thing.',
  },
];

/**
 * What the player did. Indices always refer to the question's ORIGINAL order (options are
 * shuffled only for display), so grading never depends on the shuffle.
 */
export type PlayerResponse =
  | { kind: 'single_choice'; selected: number }
  | { kind: 'multi_choice'; selected: number[] }
  | { kind: 'true_false'; value: boolean }
  | { kind: 'spot_the_bug'; lines: number[]; fix?: number }
  | { kind: 'diagram_review'; nodes?: string[]; option?: number }
  | { kind: 'ordering'; order: number[] }
  | { kind: 'matching'; assignment: (number | null)[] }
  | { kind: 'fill_blank'; text: string }
  /** Written/Spoken answers (and open_explain) are graded against the rubric. */
  | { kind: 'rubric'; text: string; covered: boolean[]; gradedBy: 'self' | 'ai' };

export interface GradeResult {
  /** 0..1 */
  score: number;
  /** Counts as a hit in combat. */
  correct: boolean;
  /** Short human-readable notes ("2 of 3 bug lines found"). */
  notes: string[];
}

const result = (score: number, notes: string[] = [], pass = 0.999): GradeResult => ({
  score: Math.max(0, Math.min(1, score)),
  correct: score >= pass,
  notes,
});

function setScore(selected: readonly number[], expected: readonly number[]): number {
  const s = new Set(selected);
  const e = new Set(expected);
  const tp = [...s].filter((x) => e.has(x)).length;
  const fp = s.size - tp;
  return e.size ? Math.max(0, (tp - fp) / e.size) : 0;
}

export function isFillBlankMatch(answer: string, accepted: readonly string[]): boolean {
  const a = compactText(answer);
  if (!a) return false;
  return accepted.some((acc) => {
    const b = compactText(acc);
    if (a === b) return true;
    // tolerate one typo on longer answers
    return b.length >= 5 && levenshtein(a, b) <= 1;
  });
}

export function gradeResponse(q: LeafQuestion, r: PlayerResponse): GradeResult {
  if (r.kind === 'rubric') {
    const score = rubricScore(r.covered);
    const n = r.covered.filter(Boolean).length;
    return result(score, [`${n} of ${r.covered.length} key points covered`], RUBRIC_PASS);
  }

  switch (q.type) {
    case 'single_choice': {
      if (r.kind !== 'single_choice') break;
      return result(q.options[r.selected]?.correct ? 1 : 0);
    }
    case 'multi_choice': {
      if (r.kind !== 'multi_choice') break;
      const expected = q.options.flatMap((o, i) => (o.correct ? [i] : []));
      const exact =
        r.selected.length === expected.length && expected.every((i) => r.selected.includes(i));
      const score = exact ? 1 : setScore(r.selected, expected);
      const found = r.selected.filter((i) => expected.includes(i)).length;
      return result(score, [`${found} of ${expected.length} correct options selected`]);
    }
    case 'true_false': {
      if (r.kind !== 'true_false') break;
      return result(r.value === q.answer ? 1 : 0);
    }
    case 'spot_the_bug': {
      if (r.kind !== 'spot_the_bug') break;
      const lineScore = setScore(r.lines, q.bugLines);
      const notes = [
        lineScore === 1 ? 'Found the faulty line' : `Bug on line ${q.bugLines.join(', ')}`,
      ];
      if (!q.fix) return result(lineScore, notes);
      const fixOk = r.fix !== undefined && q.fix.options[r.fix]?.correct === true;
      notes.push(fixOk ? 'Picked the right fix' : 'Wrong fix');
      return result(lineScore * 0.5 + (fixOk ? 0.5 : 0), notes);
    }
    case 'diagram_review': {
      if (r.kind !== 'diagram_review') break;
      if (q.faultyNodes?.length && r.nodes) {
        const s = new Set(r.nodes);
        const e = new Set(q.faultyNodes);
        const inter = [...s].filter((x) => e.has(x)).length;
        const union = new Set([...s, ...e]).size;
        return result(union ? inter / union : 0);
      }
      if (q.options && r.option !== undefined) return result(q.options[r.option]?.correct ? 1 : 0);
      return result(0);
    }
    case 'ordering': {
      if (r.kind !== 'ordering') break;
      const inPlace = r.order.filter((itemIndex, pos) => itemIndex === pos).length;
      return result(inPlace / q.items.length, [
        `${inPlace} of ${q.items.length} in the right place`,
      ]);
    }
    case 'matching': {
      if (r.kind !== 'matching') break;
      const right = r.assignment.filter((rightIndex, leftIndex) => rightIndex === leftIndex).length;
      return result(right / q.pairs.length, [`${right} of ${q.pairs.length} pairs matched`]);
    }
    case 'fill_blank': {
      if (r.kind !== 'fill_blank') break;
      return result(isFillBlankMatch(r.text, q.accepted) ? 1 : 0);
    }
    case 'open_explain':
      break;
  }
  return result(0, ['Unsupported answer for this question type']);
}

/** True when this question type can be answered in Choice mode without a rubric. */
export function hasChoiceInput(q: LeafQuestion): boolean {
  return q.type !== 'open_explain';
}
