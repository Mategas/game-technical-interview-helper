import { classTopicIds } from '../content/stats';
import type { ClassDef, ContentRegistry } from '../schema/content';
import type { Pack } from '../schema/pack';
import type { Question } from '../schema/question';
import { packTopicSpell } from './spells';
import type { RunConfig, RunContext, SpellDef } from './types';

const SPELL_WEIGHT = 3;
const CORE_WEIGHT = 0.5;
const SECONDARY_SHARE = 0.3;
/** Bank questions mixed into a pack run come up less often than the pack's own. */
export const BANK_MIX_WEIGHT = 0.3;

/**
 * Topic weights for drawing questions: the class's topics (1–3), core topics at half weight, a
 * secondary class at 30%, and equipped spells ×3. In a pack run, the pack's topics come first.
 */
export function runTopicWeights(
  config: Pick<RunConfig, 'spells' | 'mixBank'>,
  registry: Pick<ContentRegistry, 'coreTopics'>,
  cls: ClassDef,
  secondary?: ClassDef,
  pack?: Pack | null,
): Record<string, number> {
  const w: Record<string, number> = {};
  const put = (id: string, v: number) => {
    w[id] = Math.max(w[id] ?? 0, v);
  };
  const bank = !pack || config.mixBank;
  if (bank) {
    for (const t of registry.coreTopics) put(t, CORE_WEIGHT);
    for (const [t, v] of Object.entries(cls.topics)) put(t, v);
    if (secondary) {
      for (const [t, v] of Object.entries(secondary.topics)) put(t, v * SECONDARY_SHARE);
    }
  }
  if (pack) for (const t of pack.meta.topics) put(t.id, 1);
  for (const t of config.spells) if (w[t]) w[t] *= SPELL_WEIGHT;
  return w;
}

/** Topics the run's bank questions come from (to load them). */
export function bankTopics(
  registry: Pick<ContentRegistry, 'coreTopics'>,
  cls: ClassDef,
  secondary?: ClassDef,
): string[] {
  return [
    ...new Set([
      ...classTopicIds(cls, registry),
      ...(secondary ? Object.keys(secondary.topics) : []),
    ]),
  ];
}

function poolWeight(
  packIds: ReadonlySet<string> | null,
  review: ((q: Question) => number) | undefined,
): RunContext['poolWeight'] {
  if (!packIds && !review) return undefined;
  return (q) => (packIds && !packIds.has(q.id) ? BANK_MIX_WEIGHT : 1) * (review?.(q) ?? 1);
}

/** Everything the reducer needs besides the state. */
export function buildRunContext(opts: {
  registry: Pick<ContentRegistry, 'coreTopics' | 'topics'>;
  cls: ClassDef;
  pack?: Pack | null;
  bankQuestions: readonly Question[];
  mixBank?: boolean;
  /** Spaced repetition: due and new questions come up more, well-known ones less. */
  reviewWeight?: (q: Question) => number;
}): RunContext {
  const { registry, cls, pack } = opts;
  const packIds = new Set(pack?.questions.map((q) => q.id) ?? []);
  const pool: Question[] = pack
    ? [
        ...pack.questions,
        ...(opts.mixBank ? opts.bankQuestions.filter((q) => !packIds.has(q.id)) : []),
      ]
    : [...opts.bankQuestions];
  const topicName = (id: string) =>
    pack?.meta.topics.find((t) => t.id === id)?.name ??
    registry.topics.find((t) => t.id === id)?.name ??
    id;
  const spell = (id: string): SpellDef | undefined => {
    const t = registry.topics.find((x) => x.id === id);
    if (t) return { id, ...t.spell, topic: id };
    const pt = pack?.meta.topics.find((x) => x.id === id);
    return pt ? packTopicSpell(pt) : undefined;
  };
  return {
    pool,
    poolWeight: poolWeight(pack && opts.mixBank ? packIds : null, opts.reviewWeight),
    spell,
    classTopics: Object.keys(cls.topics),
    topicName,
    packBoss: pack?.meta.boss,
  };
}
