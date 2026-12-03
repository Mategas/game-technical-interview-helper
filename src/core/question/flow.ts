import type { LeafQuestion, Question } from '../schema/question';
import type { AnswerMode, GradeResult } from '../grading/grade';
import { RUBRIC_PASS } from '../grading/keywordRubric';
import { createRng, hashString } from '../rng';

/**
 * How a question is answered in a given mode:
 * - `choice`: the type's own input (options, clickable lines/nodes, drag to order…)
 * - `rubric`: free text (typed or dictated), graded against the rubric
 * - `fill`: the fill-the-blank box, which is already recall in every mode
 */
export type InputKind = 'choice' | 'rubric' | 'fill';

export function inputKindFor(q: LeafQuestion, mode: AnswerMode): InputKind {
  if (q.type === 'open_explain') return 'rubric';
  if (q.type === 'fill_blank') return 'fill';
  if (mode === 'choice') return 'choice';
  // Ordering and matching only make sense with their items visible, unless the author
  // wrote a separate prompt for answering in your own words.
  if ((q.type === 'ordering' || q.type === 'matching') && !q.writtenPrompt) return 'choice';
  return 'rubric';
}

/** The prompt to show: written/spoken answers use `writtenPrompt` when there is one. */
export function promptFor(q: LeafQuestion, kind: InputKind): string {
  return kind === 'rubric' && q.writtenPrompt ? q.writtenPrompt : q.prompt;
}

/** Answer-mode multiplier actually earned (falls back to ×1 when a question is answered by picking). */
export function effectiveMode(q: LeafQuestion, mode: AnswerMode): AnswerMode {
  const kind = inputKindFor(q, mode);
  if (kind === 'choice') return 'choice';
  if (kind === 'fill') return mode === 'spoken' ? 'written' : mode;
  return mode === 'choice' ? 'written' : mode;
}

/**
 * Display order for a question's options/items, as indices into the original arrays.
 * Deterministic for a given seed so a reload shows the same order.
 */
export function displayOrder(q: LeafQuestion, seed: number): number[] {
  const rng = createRng(hashString(`${q.id}:${seed}`));
  const range = (n: number) => Array.from({ length: n }, (_, i) => i);
  switch (q.type) {
    case 'single_choice':
    case 'multi_choice':
      return rng.shuffle(range(q.options.length));
    case 'spot_the_bug':
      return q.fix ? rng.shuffle(range(q.fix.options.length)) : [];
    case 'diagram_review':
      return q.options ? rng.shuffle(range(q.options.length)) : [];
    case 'matching':
      return rng.shuffle(range(q.pairs.length));
    case 'ordering': {
      // Never start already solved.
      const order = rng.shuffle(range(q.items.length));
      if (order.every((v, i) => v === i)) order.push(order.shift()!);
      return order;
    }
    default:
      return [];
  }
}

export interface Step {
  question: LeafQuestion;
  /** Follow-ups are a bonus: they count towards the score but not towards passing. */
  role: 'main' | 'step' | 'followUp';
}

/** Expands a question into the steps the player answers in sequence. */
export function stepsOf(q: Question): Step[] {
  if (q.type === 'scenario') return q.steps.map((s) => ({ question: s, role: 'step' as const }));
  const { followUp, ...main } = q;
  const steps: Step[] = [{ question: main as LeafQuestion, role: 'main' }];
  if (followUp) steps.push({ question: followUp, role: 'followUp' });
  return steps;
}

/** Combines per-step results into one result for the whole question. */
export function aggregate(steps: readonly Step[], results: readonly GradeResult[]): GradeResult {
  if (results.length === 0) return { score: 0, correct: false, notes: [] };
  const score = results.reduce((s, r) => s + r.score, 0) / results.length;
  const counted = steps
    .map((s, i) => ({ s, r: results[i] }))
    .filter((x): x is { s: Step; r: GradeResult } => x.r !== undefined && x.s.role !== 'followUp');
  const passed = counted.filter((x) => x.r.correct).length;
  const correct =
    counted.length === 1
      ? counted[0]!.r.correct
      : counted.length > 0 && passed / counted.length >= RUBRIC_PASS;
  const notes =
    steps.length > 1
      ? [`${results.filter((r) => r.correct).length} of ${results.length} steps right`]
      : results[0]!.notes;
  return { score, correct, notes };
}
