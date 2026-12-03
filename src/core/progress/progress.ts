import { z } from 'zod';
import { BALANCE } from '../run/balance';
import { newAchievements } from './achievements';
import { levelFor } from './levels';
import { masteryByTopic } from './mastery';
import { addDays, dayOf, reviewCard } from './srs';
import type { AnswerInput, Card, Progress, ProgressEvent, RunSummary } from './types';

export const PROGRESS_VERSION = 1;
const MAX_RUNS = 50;
const MAX_EVENTS = 300;
/** Extra XP for answering a question right on the day it was due. */
export const REVIEW_BONUS_XP = 5;
/** Repeating a question before it is due earns this share of its XP. */
const EARLY_XP_SHARE = 0.2;

export function emptyProgress(): Progress {
  return {
    version: PROGRESS_VERSION,
    xp: 0,
    cards: {},
    achievements: {},
    runs: [],
    days: { last: null, streak: 0, best: 0 },
    totals: { answered: 0, correct: 0, reviews: 0, recalled: 0 },
    events: [],
  };
}

export interface RecordOptions {
  now: Date;
  /** How many questions each topic has (bank plus library), for mastery. */
  available: (topic: string) => number | undefined;
  /** The run or study session the answers belong to. */
  session?: string;
  /** Study answers earn XP one by one; run answers earn theirs in the run itself. */
  earnXp: boolean;
}

/** What one call changed, for the screen to show. */
export interface Gains {
  xp: number;
  events: ProgressEvent[];
}

/** XP for a study answer: full for new or due questions, a fifth for early repeats. */
export function studyXp(a: AnswerInput, due: boolean): number {
  if (!a.correct) return 0;
  const base = BALANCE.rewards.xpPerDifficulty * a.difficulty * (a.recall ? 1.5 : 1);
  return Math.round(due ? base : base * EARLY_XP_SHARE);
}

/** Days-in-a-row counter, shown as a streak; 0 once a day was skipped. */
export function currentStreak(p: Progress, today: string): number {
  const last = p.days.last;
  if (!last) return 0;
  return last === today || last === addDays(today, -1) ? p.days.streak : 0;
}

function touchDay(p: Progress, today: string) {
  const d = p.days;
  if (d.last === today) return;
  d.streak = d.last === addDays(today, -1) ? d.streak + 1 : 1;
  d.best = Math.max(d.best, d.streak);
  d.last = today;
}

function pushEvent(p: Progress, e: ProgressEvent, out: ProgressEvent[]) {
  if (e.kind === 'xp') {
    // One running XP total per session.
    const same = p.events.findLast((x) => x.kind === 'xp' && x.session === e.session);
    if (same && same.kind === 'xp' && e.session) {
      same.amount += e.amount;
      out.push(e);
      return;
    }
  }
  p.events.push(e);
  if (p.events.length > MAX_EVENTS) p.events.splice(0, p.events.length - MAX_EVENTS);
  out.push(e);
}

/** Level-ups and achievements after XP or mastery changed. */
function afterChange(
  p: Progress,
  levelBefore: number,
  opts: Pick<RecordOptions, 'now' | 'available' | 'session'>,
  run: RunSummary | undefined,
  out: ProgressEvent[],
) {
  const at = opts.now.toISOString();
  const session = opts.session;
  const level = levelFor(p.xp).level;
  for (let l = levelBefore + 1; l <= level; l++) {
    pushEvent(p, { at, session, kind: 'level', level: l }, out);
  }
  const ranks = masteryByTopic(p.cards, opts.available, dayOf(opts.now));
  const bestRank = Math.max(0, ...[...ranks.values()].map((t) => t.rank));
  for (const a of newAchievements({ progress: p, run, bestRank })) {
    p.achievements[a.id] = at;
    pushEvent(p, { at, session, kind: 'achievement', id: a.id }, out);
  }
}

/**
 * Records answered questions: spaced repetition, totals, the daily streak, study XP, and any
 * rank changes, level-ups and achievements that follow. Pure: returns a new Progress.
 */
export function recordAnswers(
  p: Progress,
  answers: readonly AnswerInput[],
  opts: RecordOptions,
): { progress: Progress; gains: Gains } {
  const out: ProgressEvent[] = [];
  if (!answers.length) return { progress: p, gains: { xp: 0, events: out } };
  const next = structuredClone(p);
  const today = dayOf(opts.now);
  const at = opts.now.toISOString();
  const before = masteryByTopic(p.cards, opts.available, today);
  const levelBefore = levelFor(p.xp).level;
  let xp = 0;
  for (const a of answers) {
    const r = reviewCard(next.cards[a.questionId], a, a, today);
    next.cards[a.questionId] = r.card;
    next.totals.answered++;
    if (a.correct) next.totals.correct++;
    if (r.review) next.totals.reviews++;
    if (a.correct && a.recall) next.totals.recalled++;
    if (opts.earnXp) xp += studyXp(a, r.due) + (r.review ? REVIEW_BONUS_XP : 0);
  }
  touchDay(next, today);
  if (xp > 0) {
    next.xp += xp;
    pushEvent(next, { at, session: opts.session, kind: 'xp', amount: xp }, out);
  }
  const after = masteryByTopic(next.cards, opts.available, today);
  const touched = new Set(answers.flatMap((a) => a.topics));
  for (const topic of touched) {
    const from = before.get(topic)?.rank ?? 0;
    const rank = after.get(topic)?.rank ?? 0;
    if (from !== rank) {
      pushEvent(next, { at, session: opts.session, kind: 'rank', topic, from, rank }, out);
    }
  }
  afterChange(next, levelBefore, opts, undefined, out);
  return { progress: next, gains: { xp, events: out } };
}

/** Records a finished run (once: a run already recorded is ignored). */
export function recordRun(
  p: Progress,
  run: RunSummary,
  opts: Omit<RecordOptions, 'earnXp' | 'session'>,
): { progress: Progress; gains: Gains } {
  const out: ProgressEvent[] = [];
  if (p.runs.some((r) => r.id === run.id)) return { progress: p, gains: { xp: 0, events: out } };
  const next = structuredClone(p);
  const levelBefore = levelFor(p.xp).level;
  next.runs.unshift(run);
  if (next.runs.length > MAX_RUNS) next.runs.length = MAX_RUNS;
  next.xp += run.xp;
  const session = run.id;
  if (run.xp > 0) {
    pushEvent(next, { at: opts.now.toISOString(), session, kind: 'xp', amount: run.xp }, out);
  }
  afterChange(next, levelBefore, { ...opts, session }, run, out);
  return { progress: next, gains: { xp: run.xp, events: out } };
}

/** Questions due for review today, most overdue and least known first. */
export function dueCards(p: Progress, today: string): [string, Card][] {
  return Object.entries(p.cards)
    .filter(([, c]) => c.due <= today)
    .sort(([, a], [, b]) => a.due.localeCompare(b.due) || a.box - b.box);
}

/** Questions that will be due on `day` (not counting those already due). */
export function dueOn(p: Progress, day: string, today: string): number {
  return Object.values(p.cards).filter((c) => c.due === day && c.due > today).length;
}

/** The next day something comes due after today, if any. */
export function nextDueDay(p: Progress, today: string): string | null {
  let next: string | null = null;
  for (const c of Object.values(p.cards)) {
    if (c.due > today && (!next || c.due < next)) next = c.due;
  }
  return next;
}

// ---------------------------------------------------------------------------
// Import / export
// ---------------------------------------------------------------------------

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const CardSchema = z.object({
  box: z.number().int().min(0).max(5),
  due: Day,
  seen: z.number().int().min(0),
  correct: z.number().int().min(0),
  last: z.number().min(0).max(1),
  lastDay: Day,
  topics: z.array(z.string()).min(1),
  difficulty: z.number().int().min(1).max(5),
});
const RunSummarySchema = z.object({
  id: z.string(),
  endedAt: z.string(),
  outcome: z.enum(['offer', 'cleared', 'rejected', 'withdrew']),
  classId: z.string(),
  secondaryClassId: z.string().optional(),
  seniority: z.enum(['junior', 'mid', 'senior', 'staff']),
  mode: z.enum(['choice', 'written', 'spoken']),
  pacing: z.enum(['interview', 'study']),
  length: z.enum(['practice', 'short', 'standard']),
  seed: z.number(),
  packId: z.string().optional(),
  packTitle: z.string().optional(),
  answered: z.number(),
  correct: z.number(),
  xp: z.number(),
  bestStreak: z.number(),
  floors: z.number(),
  composure: z.number(),
  panel: z.object({ ai: z.boolean(), convinced: z.number(), of: z.number() }).optional(),
});
const EventSchema = z.union([
  z.object({
    at: z.string(),
    session: z.string().optional(),
    kind: z.literal('xp'),
    amount: z.number(),
  }),
  z.object({
    at: z.string(),
    session: z.string().optional(),
    kind: z.literal('level'),
    level: z.number(),
  }),
  z.object({
    at: z.string(),
    session: z.string().optional(),
    kind: z.literal('rank'),
    topic: z.string(),
    from: z.number(),
    rank: z.number(),
  }),
  z.object({
    at: z.string(),
    session: z.string().optional(),
    kind: z.literal('achievement'),
    id: z.string(),
  }),
]);

/** The file written by "Export progress". */
export const PROGRESS_FILE_KIND = 'the-on-site-progress';

/**
 * Reads saved or imported progress. Lenient: a broken card, run or event is dropped instead of
 * failing the whole file. Returns null when it isn't progress at all.
 */
export function parseProgress(raw: unknown): Progress | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = (
    (raw as { kind?: unknown }).kind === PROGRESS_FILE_KIND
      ? (raw as { progress?: unknown }).progress
      : raw
  ) as Record<string, unknown> | undefined;
  if (!o || typeof o !== 'object' || o.version !== PROGRESS_VERSION) return null;
  const p = emptyProgress();
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
  p.xp = Math.floor(num(o.xp));
  if (o.cards && typeof o.cards === 'object') {
    for (const [id, c] of Object.entries(o.cards as Record<string, unknown>)) {
      const parsed = CardSchema.safeParse(c);
      if (parsed.success) p.cards[id] = parsed.data;
    }
  }
  if (o.achievements && typeof o.achievements === 'object') {
    for (const [id, at] of Object.entries(o.achievements as Record<string, unknown>)) {
      if (typeof at === 'string') p.achievements[id] = at;
    }
  }
  if (Array.isArray(o.runs)) {
    p.runs = o.runs.flatMap((r) => {
      const parsed = RunSummarySchema.safeParse(r);
      return parsed.success ? [parsed.data] : [];
    });
  }
  const days = o.days as Record<string, unknown> | undefined;
  if (days && typeof days === 'object') {
    p.days = {
      last: typeof days.last === 'string' && Day.safeParse(days.last).success ? days.last : null,
      streak: Math.floor(num(days.streak)),
      best: Math.floor(num(days.best)),
    };
  }
  const totals = o.totals as Record<string, unknown> | undefined;
  if (totals && typeof totals === 'object') {
    p.totals = {
      answered: Math.floor(num(totals.answered)),
      correct: Math.floor(num(totals.correct)),
      reviews: Math.floor(num(totals.reviews)),
      recalled: Math.floor(num(totals.recalled)),
    };
  }
  if (Array.isArray(o.events)) {
    p.events = o.events.flatMap((e) => {
      const parsed = EventSchema.safeParse(e);
      return parsed.success ? [parsed.data] : [];
    });
  }
  return p;
}

/** The JSON written by "Export progress". */
export function exportProgress(p: Progress, now: Date): string {
  return JSON.stringify(
    { kind: PROGRESS_FILE_KIND, exportedAt: now.toISOString(), progress: p },
    null,
    1,
  );
}
