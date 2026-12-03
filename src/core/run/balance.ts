import type { AnswerMode } from '../grading/grade';
import type { Seniority } from '../schema/pack';
import type { NodeType, RunLength } from './types';

/** Every tuning number of the run in one place. */
export const BALANCE = {
  composure: 50,
  focus: 3,
  /** Focus regained after each encounter won. */
  focusPerWin: 1,

  damage: {
    base: 10,
    perDifficulty: 3,
    streakPerAnswer: 2,
    streakMax: 6,
    /** Follow-up questions hit harder. */
    followUp: 1.25,
    crit: 2,
  },
  modeMultiplier: { choice: 1, written: 1.5, spoken: 2 } satisfies Record<AnswerMode, number>,

  monster: {
    hp: { base: 25, perStage: 5 },
    attack: { base: 6, perStage: 2 },
  },
  elite: {
    hp: { base: 45, perStage: 8 },
    attack: { base: 9, perStage: 2 },
  },
  panelist: { hp: 30, attack: 8, maxExchanges: 3, maxFollowUps: 2, failHit: 2 },

  /** Timeout: the monster gets a free hit at this fraction of its attack. */
  timeoutHit: 0.5,
  /** Wrong follow-up answers cost this fraction of a hit. */
  followUpMissHit: 0.5,

  spells: {
    heal: 8,
    time: 30,
    focus: 2,
    cost: 1,
    /** What each mastery rank above Novice adds to the spell. */
    perRank: { heal: 2, time: 5, crit: 0.25 },
    /** Empowered (Expert and Master): Focus spells give one more. */
    empoweredFocus: 1,
    /** Empowered shields restore this much Composure when they block. */
    shieldHeal: 5,
  },

  /** Résumé perks (see data/perks.ts). */
  perks: { kudos: 15, composure: 5, focus: 1, restHeal: 0.45, mentorFocus: 1 },

  /** Soft timer, seconds, per question (one step of a scenario counts as a question). */
  timer: {
    choice: { base: 40, perDifficulty: 10 },
    written: { base: 90, perDifficulty: 20 },
    incident: 0.75,
  },

  rewards: {
    kudos: { encounter: [10, 15], elite: [25, 35] },
    xpPerDifficulty: 5,
    encounterXp: 10,
    eliteXp: 30,
    panelXp: 100,
    /** Coffee Break rest. */
    restHeal: 0.3,
    reviewXp: 20,
  },
  shop: { items: 3, price: [40, 70], heal: { cost: 25, amount: 0.3 } },
} as const;

/** Difficulty weights (d1..d5) by seniority. Elites and the panel shift one tier up. */
export const DIFFICULTY_MIX: Record<Seniority, [number, number, number, number, number]> = {
  junior: [4, 4, 1, 0.3, 0.1],
  mid: [1, 4, 4, 2, 0.3],
  senior: [0.3, 1, 4, 4, 2],
  staff: [0.1, 0.3, 2, 4, 4],
};

export function difficultyWeights(
  seniority: Seniority,
  shift: number,
): [number, number, number, number, number] {
  const w = DIFFICULTY_MIX[seniority];
  const out = [0, 0, 0, 0, 0] as [number, number, number, number, number];
  for (let i = 0; i < 5; i++) {
    const from = Math.max(0, Math.min(4, i - shift));
    out[i] = w[from]!;
  }
  return out;
}

/**
 * How hard a run is. Stored as a seniority (it sets the questions' difficulty and the title on
 * the offer letter), but shown to the player as a game difficulty.
 */
export const SENIORITY_INFO: Record<
  Seniority,
  { name: string; skulls: number; desc: string; offer: string }
> = {
  junior: { name: 'Casual', skulls: 1, desc: 'Mostly ★–★★ questions. A warm-up.', offer: 'Junior' },
  mid: {
    name: 'Normal',
    skulls: 2,
    desc: 'Mostly ★★–★★★★. The usual on-site.',
    offer: 'Mid-level',
  },
  senior: { name: 'Hard', skulls: 3, desc: 'Mostly ★★★–★★★★★. Deep dives.', offer: 'Senior' },
  staff: { name: 'Nightmare', skulls: 4, desc: 'Mostly ★★★★–★★★★★. No mercy.', offer: 'Staff' },
};

/** Stages of the on-site and how many floors each has, by run length. */
export const STAGES: Record<RunLength, { name: string; floors: number }[]> = {
  practice: [{ name: 'Practice', floors: 1 }],
  short: [
    { name: 'Phone Screen', floors: 2 },
    { name: 'Technical', floors: 2 },
    { name: 'System Design', floors: 1 },
  ],
  standard: [
    { name: 'Phone Screen', floors: 3 },
    { name: 'Technical', floors: 4 },
    { name: 'System Design', floors: 3 },
  ],
};

export const RUN_LENGTHS: { id: RunLength; name: string; desc: string }[] = [
  { id: 'short', name: 'Short', desc: '~7 floors, 15–20 minutes.' },
  { id: 'standard', name: 'Standard', desc: '~12 floors, about 40 minutes.' },
  { id: 'practice', name: 'Quick battle', desc: 'One encounter, no map.' },
];

export const NODE_INFO: Record<NodeType, { icon: string; name: string; desc: string }> = {
  encounter: { icon: '⚔', name: 'Encounter', desc: 'A concept monster. Answer to fight it.' },
  elite: { icon: '💀', name: 'Elite', desc: 'Harder questions and more HP. Drops an item.' },
  'code-review': {
    icon: '🐛',
    name: 'Code Review',
    desc: 'Mostly spot-the-bug and questions with code.',
  },
  architecture: {
    icon: '🗺',
    name: 'Architecture',
    desc: 'Diagrams, ordering and system design.',
  },
  incident: { icon: '🔥', name: 'Incident', desc: 'Scenarios against a tighter clock.' },
  coffee: { icon: '☕', name: 'Coffee Break', desc: 'Rest, or review a question you missed.' },
  shop: { icon: '📚', name: 'Docs Library', desc: 'Spend kudos on items.' },
  event: { icon: '❓', name: 'Event', desc: 'Something happens in the office.' },
  panel: { icon: '👑', name: 'Final Panel', desc: 'Three interviewers. Convince them all.' },
};

export const COMBAT_NODES: ReadonlySet<NodeType> = new Set([
  'encounter',
  'elite',
  'code-review',
  'architecture',
  'incident',
]);
