import type { AnswerMode } from '../grading/grade';
import type { LeafQuestion } from '../schema/question';
import { SPELL_EFFECTS, type SpellEffect } from '../schema/content';
import { inputKindFor } from '../question/flow';
import { hashString } from '../rng';
import { BALANCE } from './balance';
import { SOFT_SKILLS } from './data/softSkills';
import type { Aids, Encounter, RunState, SpellDef } from './types';

/** From this mastery rank (Expert) on, a spell gets its empowered effect. */
export const EMPOWERED_RANK = 3;

/** What a spell does at a mastery rank (0 Novice … 4 Master). */
export function spellPower(rank: number) {
  const r = Math.max(0, Math.min(4, Math.floor(rank)));
  const b = BALANCE.spells;
  const empowered = r >= EMPOWERED_RANK;
  return {
    rank: r,
    empowered,
    heal: b.heal + b.perRank.heal * r,
    time: b.time + b.perRank.time * r,
    crit: BALANCE.damage.crit + b.perRank.crit * r,
    focus: b.focus + (empowered ? b.empoweredFocus : 0),
    shieldHeal: empowered ? b.shieldHeal : 0,
  };
}

/** What the effect does, at a mastery rank. */
export function effectDesc(effect: SpellEffect, rank = 0): string {
  const p = spellPower(rank);
  switch (effect) {
    case 'eliminate':
      return p.empowered
        ? 'Removes two wrong options (in your own words: reveals two key points).'
        : 'Removes a wrong option (in your own words: reveals a key point).';
    case 'hint':
      return p.empowered
        ? 'Shows a hint and reveals a key point.'
        : 'Shows a hint (or a key point when there is none).';
    case 'clarify':
      return p.empowered
        ? 'Reveals a constraint the interviewer would tell you if asked, and a hint.'
        : 'Reveals a constraint the interviewer would tell you if asked.';
    case 'time':
      return `+${p.time} seconds on the clock.`;
    case 'heal':
      return `+${p.heal} Composure.`;
    case 'shield':
      return p.empowered
        ? `Blocks the next hit and restores ${p.shieldHeal} Composure.`
        : 'Blocks the next hit.';
    case 'focus':
      return `+${p.focus} Focus, free, once per encounter.`;
    case 'retry':
      return p.empowered
        ? 'Your next wrong answer does not count, and you get a hint (not for written answers).'
        : 'Your next wrong answer does not count (not for written answers).';
    case 'crit':
      return p.crit === 2
        ? 'Your next correct answer deals double damage.'
        : `Your next correct answer deals ×${p.crit} damage.`;
  }
}

const ICONS: Record<SpellEffect, string> = {
  eliminate: '✂',
  hint: '💡',
  clarify: '?',
  time: '⏱',
  heal: '♥',
  shield: '🛡',
  focus: '✦',
  retry: '↶',
  crit: '✸',
};

/** Icon and base (Novice) description of each effect. */
export const EFFECT_INFO = Object.fromEntries(
  SPELL_EFFECTS.map((e) => [e, { icon: ICONS[e], desc: effectDesc(e, 0) }]),
) as Record<SpellEffect, { icon: string; desc: string }>;

/** Mastery rank a spell is cast at in this run: its topic's rank when the run started. */
export function spellRank(state: Pick<RunState, 'config'>, spell: SpellDef): number {
  if (spell.soft || !spell.topic) return 0;
  return state.config.spellRanks?.[spell.topic] ?? 0;
}

export function emptyAids(leafId: string | null = null): Aids {
  return {
    leafId,
    hints: 0,
    clarified: false,
    eliminated: [],
    rubricRevealed: [],
    extraTime: 0,
    timedOut: false,
    spellsUsed: [],
  };
}

/** Aids for this leaf (fresh ones when the question on screen changed). */
export function aidsFor(enc: Encounter, leafId: string): Aids {
  return enc.aids.leafId === leafId ? enc.aids : emptyAids(leafId);
}

/** A spell for a pack topic that has no built-in spell: a stable effect from its id. */
export function packTopicSpell(topic: { id: string; name: string }): SpellDef {
  const usable = SPELL_EFFECTS.filter((e) => e !== 'focus');
  const effect = usable[hashString(topic.id) % usable.length]!;
  return {
    id: topic.id,
    name: topic.name,
    effect,
    flavor: `You know ${topic.name} from your own project.`,
    topic: topic.id,
  };
}

/** Wrong options that can still be removed: never the last wrong one. */
function removableOptions(q: LeafQuestion, eliminated: readonly number[]): number[] {
  let options: { correct?: boolean }[] | undefined;
  if (q.type === 'single_choice' || q.type === 'multi_choice') options = q.options;
  else if (q.type === 'diagram_review') options = q.options;
  else if (q.type === 'spot_the_bug') options = q.fix?.options;
  if (!options) return [];
  const wrong = options.flatMap((o, i) => (o.correct ? [] : [i]));
  const left = wrong.filter((i) => !eliminated.includes(i));
  return left.length > 1 ? left : [];
}

/**
 * What "eliminate" does to this question: remove a wrong option, or (when answering in your
 * own words, or when there are no options to remove) reveal a key point. Deterministic.
 */
export function eliminateTarget(
  q: LeafQuestion,
  mode: AnswerMode,
  aids: Pick<Aids, 'eliminated' | 'rubricRevealed'>,
): { option: number } | { rubric: number } | null {
  const kind = inputKindFor(q, mode);
  if (kind === 'choice') {
    const left = removableOptions(q, aids.eliminated);
    if (left.length) {
      return { option: left[hashString(`${q.id}:${aids.eliminated.length}`) % left.length]! };
    }
  }
  const rubric = nextRubricPoint(q, aids.rubricRevealed);
  return rubric === null ? null : { rubric };
}

/** The next key point to reveal; always leaves at least one hidden. */
export function nextRubricPoint(q: LeafQuestion, revealed: readonly number[]): number | null {
  if (revealed.length >= q.rubric.length - 1) return null;
  for (let i = 0; i < q.rubric.length; i++) if (!revealed.includes(i)) return i;
  return null;
}

/** Focus a cast costs: topic spells are free on their own topic; "focus" is always free. */
export function spellCost(spell: SpellDef, leaf: LeafQuestion): number {
  if (spell.effect === 'focus') return 0;
  if (!spell.soft && spell.topic && leaf.topics.includes(spell.topic)) return 0;
  return BALANCE.spells.cost;
}

/** Spells available in a run: equipped topic spells, then the soft skills. */
export function runSpells(state: RunState, spell: (id: string) => SpellDef | undefined) {
  const topic = state.config.spells.flatMap((id) => {
    const s = spell(id);
    return s ? [{ ...s, id, topic: id }] : [];
  });
  return [...topic, ...SOFT_SKILLS];
}

/** Whether the spell can be cast right now, and if not, why (for the button's tooltip). */
export function castCheck(
  state: RunState,
  spell: SpellDef,
  leaf: LeafQuestion,
  mode: AnswerMode,
): { ok: true; cost: number } | { ok: false; reason: string } {
  const enc = state.encounter;
  if (!enc || enc.outcome !== 'fighting' || enc.questionDone) {
    return { ok: false, reason: 'Only during a question.' };
  }
  const aids = aidsFor(enc, leaf.id);
  if (aids.spellsUsed.includes(spell.id))
    return { ok: false, reason: 'Already cast on this question.' };
  const cost = spellCost(spell, leaf);
  if (state.focus < cost) return { ok: false, reason: 'Not enough Focus.' };
  const kind = inputKindFor(leaf, mode);
  switch (spell.effect) {
    case 'clarify':
      if (!leaf.clarification) return { ok: false, reason: 'Nothing to clarify on this one.' };
      if (aids.clarified) return { ok: false, reason: 'Already clarified.' };
      break;
    case 'hint':
      if (
        (leaf.hints?.length ?? 0) <= aids.hints &&
        nextRubricPoint(leaf, aids.rubricRevealed) === null
      )
        return { ok: false, reason: 'No more hints.' };
      break;
    case 'eliminate':
      if (!eliminateTarget(leaf, mode, aids))
        return { ok: false, reason: 'Nothing left to remove.' };
      break;
    case 'time':
      if (state.config.pacing !== 'interview')
        return { ok: false, reason: 'No timer in study pacing.' };
      break;
    case 'heal':
      if (state.composure >= state.maxComposure) return { ok: false, reason: 'Composure is full.' };
      break;
    case 'shield':
      if (enc.shield) return { ok: false, reason: 'Already shielded.' };
      break;
    case 'focus':
      if (enc.focusCast) return { ok: false, reason: 'Once per encounter.' };
      if (state.focus >= state.maxFocus) return { ok: false, reason: 'Focus is full.' };
      break;
    case 'retry':
      if (kind === 'rubric') return { ok: false, reason: 'Not for answers in your own words.' };
      if (enc.retry) return { ok: false, reason: 'Already active.' };
      break;
    case 'crit':
      if (enc.crit) return { ok: false, reason: 'Already active.' };
      break;
  }
  return { ok: true, cost };
}
