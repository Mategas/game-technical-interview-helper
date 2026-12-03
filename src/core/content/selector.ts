import type { Question, QuestionType } from '../schema/question';
import type { Rng } from '../rng';

export interface SelectOptions {
  /** Topic id → weight. Questions are drawn proportionally to their best-matching topic weight. */
  topicWeights: Record<string, number>;
  /** Weight per difficulty (index 0 = d1). Zero excludes a tier. */
  difficultyWeights?: [number, number, number, number, number];
  types?: QuestionType[];
  count: number;
  exclude?: ReadonlySet<string>;
  /** Extra weight per question id, e.g. from spaced repetition (missed questions come back). */
  boost?: (id: string) => number;
  /** Weight per question type; types not listed keep weight 1. */
  typeWeights?: Partial<Record<QuestionType, number>>;
  /** Any other weighting (e.g. "has code", "comes from the pack"). */
  weight?: (q: Question) => number;
}

/** Draws up to `count` distinct questions, weighting by topic, difficulty and boosts. */
export function selectQuestions(
  pool: readonly Question[],
  rng: Rng,
  opts: SelectOptions,
): Question[] {
  const dw = opts.difficultyWeights ?? [1, 1, 1, 1, 1];
  const candidates = pool.filter(
    (q) =>
      !opts.exclude?.has(q.id) &&
      (!opts.types || opts.types.includes(q.type)) &&
      q.topics.some((t) => (opts.topicWeights[t] ?? 0) > 0),
  );
  const weightOf = (q: Question) => {
    const topicW = Math.max(...q.topics.map((t) => opts.topicWeights[t] ?? 0));
    return (
      topicW *
      (dw[q.difficulty - 1] ?? 0) *
      (opts.boost?.(q.id) ?? 1) *
      (opts.typeWeights?.[q.type] ?? 1) *
      (opts.weight?.(q) ?? 1)
    );
  };
  // If the difficulty filter leaves nothing, fall back to ignoring difficulty.
  if (!candidates.some((q) => weightOf(q) > 0)) return rng.shuffle(candidates).slice(0, opts.count);

  const picked: Question[] = [];
  const remaining = candidates.filter((q) => weightOf(q) > 0);
  while (picked.length < opts.count && remaining.length) {
    const q = rng.weighted(remaining, weightOf);
    picked.push(q);
    remaining.splice(remaining.indexOf(q), 1);
  }
  return picked;
}
