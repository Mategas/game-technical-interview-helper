import type { AnswerMode, GradeResult } from '../grading/grade';
import type { LeafQuestion } from '../schema/question';
import { effectiveMode, inputKindFor } from '../question/flow';
import { BALANCE } from './balance';
import type { NodeType } from './types';

export interface DamageInput {
  leaf: LeafQuestion;
  role: 'main' | 'step' | 'followUp';
  /** The answer mode the question was shown in (the multiplier actually earned may be lower). */
  mode: AnswerMode;
  result: GradeResult;
  /** Correct answers in a row before this one. */
  streak: number;
  crit: boolean;
  /** Multiplier of the crit (default ×2; mastery raises it). */
  critMultiplier?: number;
  items: readonly string[];
  nodeType: NodeType;
}

/** Multiplier earned for this question: picking from options always counts as Choice. */
export function modeMultiplier(leaf: LeafQuestion, mode: AnswerMode): number {
  return BALANCE.modeMultiplier[effectiveMode(leaf, mode)];
}

/** Damage dealt by a correct answer (0 for a wrong one). */
export function damageFor(i: DamageInput): number {
  if (!i.result.correct) return 0;
  const d = BALANCE.damage;
  const streakBonus = Math.min(d.streakMax, i.streak * d.streakPerAnswer);
  let dmg = d.base + d.perDifficulty * (i.leaf.difficulty - 1) + streakBonus;
  const kind = inputKindFor(i.leaf, i.mode);
  dmg *= modeMultiplier(i.leaf, i.mode);
  // A passing written answer hits as hard as it was complete.
  if (kind === 'rubric') dmg *= i.result.score;
  if (kind !== 'choice' && i.items.includes('mechanical-keyboard') && i.mode !== 'choice') dmg += 3;
  if (i.nodeType === 'code-review' && i.items.includes('linter')) dmg *= 1.5;
  if (i.nodeType === 'architecture' && i.items.includes('whiteboard-markers')) dmg *= 1.5;
  if (i.role === 'followUp') dmg *= d.followUp;
  if (i.crit) dmg *= i.critMultiplier ?? d.crit;
  return Math.max(1, Math.round(dmg));
}

/**
 * How hard the monster hits back after a wrong answer. A partly-right written answer softens
 * the blow; a missed follow-up costs half a hit.
 */
export function hurtFor(i: {
  attack: number;
  leaf: LeafQuestion;
  mode: AnswerMode;
  role: 'main' | 'step' | 'followUp';
  result: GradeResult;
}): number {
  if (i.result.correct) return 0;
  let hit = i.attack;
  if (inputKindFor(i.leaf, i.mode) === 'rubric') hit *= 1 - i.result.score;
  if (i.role === 'followUp') hit *= BALANCE.followUpMissHit;
  return Math.max(1, Math.round(hit));
}

export function timeoutHit(attack: number): number {
  return Math.max(1, Math.round(attack * BALANCE.timeoutHit));
}

/** Soft time limit in seconds for one question (or one scenario step). */
export function timeLimit(
  leaf: LeafQuestion,
  mode: AnswerMode,
  items: readonly string[],
  nodeType: NodeType,
): number {
  const kind = inputKindFor(leaf, mode);
  const t = kind === 'rubric' ? BALANCE.timer.written : BALANCE.timer.choice;
  let s = t.base + t.perDifficulty * (leaf.difficulty - 1);
  // Reading code or a diagram takes longer.
  if (leaf.code || leaf.diagram) s += 15;
  if (nodeType === 'incident') s *= BALANCE.timer.incident;
  if (items.includes('headphones')) s *= 1.25;
  return Math.round(s / 5) * 5;
}

export function monsterStats(kind: 'normal' | 'elite' | 'panelist', stage: number) {
  if (kind === 'panelist') return { hp: BALANCE.panelist.hp, attack: BALANCE.panelist.attack };
  const b = kind === 'elite' ? BALANCE.elite : BALANCE.monster;
  return {
    hp: b.hp.base + b.hp.perStage * stage,
    attack: b.attack.base + b.attack.perStage * stage,
  };
}

/**
 * A panelist's doubt (HP). It scales with the mode the panel is answered in, so convincing
 * someone takes about two strong answers in any mode and the follow-ups get asked. A live AI
 * panel is always answered in your own words (at least Written).
 */
export function panelistHp(mode: AnswerMode, ai: boolean): number {
  const m = ai && mode === 'choice' ? 'written' : mode;
  return Math.round(BALANCE.panelist.hp * BALANCE.modeMultiplier[m]);
}

/** XP for a correct answer. */
export function xpFor(leaf: LeafQuestion, mode: AnswerMode, items: readonly string[]): number {
  const xp = BALANCE.rewards.xpPerDifficulty * leaf.difficulty * modeMultiplier(leaf, mode);
  return Math.round(items.includes('imposter-syndrome') ? xp * 1.25 : xp);
}
