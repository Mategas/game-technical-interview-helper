import { selectQuestions } from '../content/selector';
import type { Rng } from '../rng';
import type { Question, QuestionType } from '../schema/question';
import { difficultyWeights } from './balance';
import { monsterById } from './data/monsters';
import { personaById } from './data/panel';
import type { Encounter, NodeType, RunContext, RunState } from './types';

/** Question types each kind of room prefers. */
const NODE_TYPE_WEIGHTS: Partial<Record<NodeType, Partial<Record<QuestionType, number>>>> = {
  'code-review': { spot_the_bug: 5 },
  architecture: { diagram_review: 5, ordering: 3 },
  incident: { scenario: 5 },
};

const SYSTEM_DESIGN_TOPICS = ['system-design', 'data-system-design', 'solutions-architecture'];

/** Roughly how many questions a run asks, to warn when the pool is smaller. */
export const QUESTIONS_NEEDED = { practice: 4, short: 22, standard: 40 } as const;

/** Topic weights and filters for the next question of this encounter. */
export function drawOptions(state: RunState, ctx: RunContext, enc: Encounter) {
  const topicWeights = { ...state.topicWeights };
  const boost = (topics: readonly string[], by: number) => {
    for (const t of topics) if (topicWeights[t]) topicWeights[t] *= by;
  };
  let shift = 0;
  let typeWeights: Partial<Record<QuestionType, number>> | undefined;
  let extra: ((q: Question) => number) | undefined;

  if (enc.kind === 'panel' && enc.panel) {
    const persona = personaById(enc.foeId);
    shift = 1 + (persona?.difficultyShift ?? 0);
    // A live AI interview asks one question at a time: no multi-step scenarios.
    typeWeights = enc.panel.ai ? { ...persona?.typeWeights, scenario: 0 } : persona?.typeWeights;
    const preferred = new Set([
      ...(persona?.topics ?? []),
      ...(persona?.id === 'staff-engineer' ? ctx.classTopics : []),
      ...state.panelIntel,
    ]);
    // Preferred topics are only a preference: anything in the pool can still come up.
    extra = (q) => (q.topics.some((t) => preferred.has(t)) ? 4 : 1);
  } else {
    const monster = monsterById(enc.foeId);
    if (monster) boost(monster.topics, 3);
    if (enc.nodeType === 'elite') shift = 1;
    typeWeights = NODE_TYPE_WEIGHTS[enc.nodeType];
    if (enc.nodeType === 'code-review') extra = (q) => (hasCode(q) ? 3 : 1);
    if (enc.nodeType === 'architecture') {
      extra = (q) => (q.topics.some((t) => SYSTEM_DESIGN_TOPICS.includes(t)) || q.diagram ? 3 : 1);
    }
  }

  const poolWeight = ctx.poolWeight;
  return {
    topicWeights,
    difficultyWeights: difficultyWeights(state.config.seniority, shift),
    typeWeights,
    weight: (q: Question) => (extra?.(q) ?? 1) * (poolWeight?.(q) ?? 1),
  };
}

function hasCode(q: Question): boolean {
  if (q.type === 'scenario') return Boolean(q.code) || q.steps.some((s) => s.code);
  return Boolean(q.code);
}

/**
 * The next question for an encounter. Never repeats a question until the pool runs out; then
 * questions the player missed come back first, then anything not asked in this encounter.
 */
export function drawQuestion(
  state: RunState,
  ctx: RunContext,
  enc: Encounter,
  rng: Rng,
): Question | null {
  if (!ctx.pool.length) return null;
  const opts = drawOptions(state, ctx, enc);
  const inEncounter = new Set(enc.asked);
  const seen = new Set([...state.seen, ...enc.asked]);
  const fresh = selectQuestions(ctx.pool, rng, { ...opts, count: 1, exclude: seen })[0];
  if (fresh) return fresh;

  // Recycling: missed questions first, then the rest.
  const missed = new Set(state.missed);
  const recycled = selectQuestions(ctx.pool, rng, {
    ...opts,
    count: 1,
    exclude: inEncounter,
    boost: (id) => (missed.has(id) ? 10 : 1),
  })[0];
  if (recycled) return recycled;
  const any = ctx.pool.filter((q) => !inEncounter.has(q.id));
  return any.length ? rng.pick(any) : rng.pick(ctx.pool);
}

/** A quick true/false-style question for events (the Slack ping). */
export function drawBonusQuestion(state: RunState, ctx: RunContext, rng: Rng): Question | null {
  const quick = ctx.pool.filter(
    (q) => q.type === 'true_false' || q.type === 'single_choice' || q.type === 'fill_blank',
  );
  if (!quick.length) return null;
  const unseen = quick.filter((q) => !state.seen.includes(q.id));
  const from = unseen.length ? unseen : quick;
  const tf = from.filter((q) => q.type === 'true_false');
  return rng.pick(tf.length ? tf : from);
}
