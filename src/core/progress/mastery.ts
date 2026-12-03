import { isDue, strength } from './srs';
import type { Card } from './types';

/**
 * Topic mastery: how well you know a topic's questions, kept honest by spaced repetition.
 * It is the average strength of your best-known questions in the topic, out of
 * `min(MASTERY_TARGET, questions available)`, so a topic with only three questions can still
 * be mastered, and a big one needs ten questions you really know.
 */

export const RANKS = [
  { name: 'Novice', icon: '○' },
  { name: 'Apprentice', icon: '◔' },
  { name: 'Adept', icon: '◑' },
  { name: 'Expert', icon: '◕' },
  { name: 'Master', icon: '●' },
] as const;
/** Mastery (0..1) needed for each rank. */
export const RANK_AT = [0, 0.2, 0.4, 0.65, 0.9] as const;
export const MASTERY_TARGET = 10;

export function rankFor(mastery: number): number {
  let rank = 0;
  RANK_AT.forEach((at, i) => {
    if (mastery >= at - 1e-9) rank = i;
  });
  return rank;
}

export const rankName = (rank: number) => RANKS[Math.max(0, Math.min(4, rank))]!.name;

/** Mastery of a topic, 0..1, from the cards tagged with it. */
export function topicMastery(cards: readonly Card[], available: number): number {
  const n = Math.max(1, Math.min(MASTERY_TARGET, Math.max(available, 0)));
  const best = cards
    .map(strength)
    .sort((a, b) => b - a)
    .slice(0, n);
  return Math.min(1, best.reduce((s, x) => s + x, 0) / n);
}

export interface TopicProgress {
  topic: string;
  mastery: number;
  rank: number;
  /** Distinct questions answered. */
  seen: number;
  /** Answers, and right answers, over all time. */
  answered: number;
  correct: number;
  /** Questions due for review today. */
  due: number;
}

/** Cards grouped by topic. */
export function cardsByTopic(cards: Record<string, Card>): Map<string, Card[]> {
  const out = new Map<string, Card[]>();
  for (const c of Object.values(cards)) {
    for (const t of c.topics) {
      const list = out.get(t);
      if (list) list.push(c);
      else out.set(t, [c]);
    }
  }
  return out;
}

/**
 * Progress per topic the player has answered. `available` says how many questions a topic has
 * (bank plus library); unknown topics count as having the full target.
 */
export function masteryByTopic(
  cards: Record<string, Card>,
  available: (topic: string) => number | undefined,
  today: string,
): Map<string, TopicProgress> {
  const out = new Map<string, TopicProgress>();
  for (const [topic, list] of cardsByTopic(cards)) {
    const avail = Math.max(available(topic) ?? MASTERY_TARGET, list.length);
    const mastery = topicMastery(list, avail);
    out.set(topic, {
      topic,
      mastery,
      rank: rankFor(mastery),
      seen: list.length,
      answered: list.reduce((s, c) => s + c.seen, 0),
      correct: list.reduce((s, c) => s + c.correct, 0),
      due: list.filter((c) => isDue(c, today)).length,
    });
  }
  return out;
}

/** Rank of each topic, for the run's spells (0 when never answered). */
export function topicRanks(
  topics: readonly string[],
  cards: Record<string, Card>,
  available: (topic: string) => number | undefined,
  today: string,
): Record<string, number> {
  const all = masteryByTopic(cards, available, today);
  return Object.fromEntries(topics.map((t) => [t, all.get(t)?.rank ?? 0]));
}
