import { describe, expect, it } from 'vitest';
import { addDays, dayOf, reviewCard, reviewWeight } from '@/core/progress/srs';
import { masteryByTopic, rankFor, topicMastery } from '@/core/progress/mastery';
import { levelFor, xpToReach } from '@/core/progress/levels';
import {
  currentStreak,
  dueCards,
  emptyProgress,
  exportProgress,
  parseProgress,
  recordAnswers,
  recordRun,
} from '@/core/progress/progress';
import type { AnswerInput, Card, RunSummary } from '@/core/progress/types';
import { perksForLevel } from '@/core/run/data/perks';

const DAY = '2026-12-03';
const at = (day: string) => new Date(`${day}T10:00:00`);
const q = { topics: ['sql'], difficulty: 3 };
const right = { correct: true, score: 1, recall: true };
const rightChoice = { correct: true, score: 1, recall: false };
const wrong = { correct: false, score: 0, recall: true };

const answer = (id: string, over: Partial<AnswerInput> = {}): AnswerInput => ({
  questionId: id,
  topics: ['sql'],
  difficulty: 3,
  correct: true,
  score: 1,
  recall: true,
  ...over,
});
const opts = (day = DAY, over: Partial<Parameters<typeof recordAnswers>[2]> = {}) => ({
  now: at(day),
  available: () => 5,
  session: 's1',
  earnXp: true,
  ...over,
});

describe('spaced repetition', () => {
  it('local days and day arithmetic', () => {
    expect(dayOf(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('a right answer moves the card up a box and spaces the next review', () => {
    const first = reviewCard(undefined, q, right, DAY);
    expect(first.card).toMatchObject({ box: 1, due: addDays(DAY, 1), seen: 1, correct: 1 });
    expect(first.due).toBe(true);
    expect(first.review).toBe(false);

    // Answering again the same day doesn't move it: it isn't due.
    const early = reviewCard(first.card, q, right, DAY);
    expect(early.card.box).toBe(1);
    expect(early.card.due).toBe(addDays(DAY, 1));
    expect(early.due).toBe(false);

    // On the due day it moves up and waits three days.
    const due = reviewCard(first.card, q, right, addDays(DAY, 1));
    expect(due.card).toMatchObject({ box: 2, due: addDays(DAY, 4) });
    expect(due.review).toBe(true);
  });

  it('picking options only reaches box 3; recall goes to box 5', () => {
    let card: Card | undefined;
    let day = DAY;
    for (let i = 0; i < 6; i++) {
      card = reviewCard(card, q, rightChoice, day).card;
      day = card.due;
    }
    expect(card!.box).toBe(3);
    for (let i = 0; i < 3; i++) {
      card = reviewCard(card, q, right, day).card;
      day = card.due;
    }
    expect(card!.box).toBe(5);
  });

  it('wrong drops two boxes and is due today; partly right drops one', () => {
    const card: Card = { ...reviewCard(undefined, q, right, DAY).card, box: 4 };
    expect(reviewCard(card, q, wrong, DAY).card).toMatchObject({ box: 2, due: DAY });
    const partial = reviewCard(card, q, { correct: false, score: 0.5, recall: true }, DAY);
    expect(partial.card).toMatchObject({ box: 3, due: addDays(DAY, 1) });
  });

  it('due and new questions are drawn more often than known ones', () => {
    const due = { ...reviewCard(undefined, q, wrong, DAY).card };
    const known = { ...reviewCard(undefined, q, right, DAY).card, box: 4, due: addDays(DAY, 9) };
    expect(reviewWeight(due, DAY)).toBeGreaterThan(reviewWeight(undefined, DAY));
    expect(reviewWeight(undefined, DAY)).toBeGreaterThan(reviewWeight(known, DAY));
  });
});

describe('mastery', () => {
  const card = (box: number): Card => ({ ...reviewCard(undefined, q, right, DAY).card, box });

  it('averages the best-known questions, out of the topic size (up to 10)', () => {
    expect(topicMastery([card(5), card(5)], 2)).toBe(1);
    expect(topicMastery([card(5), card(5)], 4)).toBe(0.5);
    // A big topic needs ten known questions, and extra weak ones don't add up to mastery.
    const many = Array.from({ length: 40 }, () => card(1));
    expect(topicMastery(many, 100)).toBeCloseTo(0.2);
  });

  it('ranks', () => {
    expect([0, 0.19, 0.2, 0.4, 0.65, 0.9, 1].map(rankFor)).toEqual([0, 0, 1, 2, 3, 4, 4]);
  });

  it('per topic, with unknown topics measured against the full target', () => {
    const cards = { a: card(5), b: { ...card(5), topics: ['sql', 'spark'] } };
    const m = masteryByTopic(cards, (t) => (t === 'sql' ? 2 : undefined), DAY);
    expect(m.get('sql')).toMatchObject({ rank: 4, seen: 2 });
    expect(m.get('spark')).toMatchObject({ mastery: 0.1, rank: 0, seen: 1 });
  });
});

describe('levels and perks', () => {
  it('each level costs 50 XP more than the last', () => {
    expect([1, 2, 3, 5, 10].map(xpToReach)).toEqual([0, 100, 250, 700, 2700]);
    expect(levelFor(0)).toMatchObject({ level: 1, into: 0, span: 100 });
    expect(levelFor(260)).toMatchObject({ level: 3, into: 10, span: 200 });
  });

  it('perks unlock by level', () => {
    expect(perksForLevel(1)).toEqual([]);
    expect(perksForLevel(5)).toEqual(['side-project', 'morning-run', 'good-sleep']);
  });
});

describe('recording answers', () => {
  it('updates cards, totals, the daily streak and study XP', () => {
    const { progress, gains } = recordAnswers(
      emptyProgress(),
      [answer('a'), answer('b', { correct: false, score: 0 })],
      opts(),
    );
    expect(progress.totals).toEqual({ answered: 2, correct: 1, reviews: 0, recalled: 1 });
    expect(progress.cards.a!.box).toBe(1);
    expect(progress.cards.b!.box).toBe(0);
    expect(progress.days).toEqual({ last: DAY, streak: 1, best: 1 });
    // 5 XP × difficulty 3 × 1.5 for recall.
    expect(gains.xp).toBe(23);
    expect(progress.xp).toBe(23);
    expect(dueCards(progress, DAY).map(([id]) => id)).toEqual(['b']);
  });

  it('runs earn their XP at the end, not per answer', () => {
    const { progress } = recordAnswers(
      emptyProgress(),
      [answer('a')],
      opts(DAY, { earnXp: false }),
    );
    expect(progress.xp).toBe(0);
    expect(progress.totals.answered).toBe(1);
  });

  it('early repeats earn a fifth; reviews on the due day earn a bonus', () => {
    let p = recordAnswers(emptyProgress(), [answer('a')], opts()).progress;
    const early = recordAnswers(p, [answer('a')], opts());
    expect(early.gains.xp).toBe(5);
    p = early.progress;
    const due = recordAnswers(p, [answer('a')], opts(addDays(DAY, 1)));
    expect(due.gains.xp).toBe(23 + 5);
    expect(due.progress.totals.reviews).toBe(1);
  });

  it('reports rank changes, achievements and level-ups once', () => {
    // A topic with one question: answering it right makes you an Apprentice.
    const first = recordAnswers(emptyProgress(), [answer('a')], opts(DAY, { available: () => 1 }));
    const kinds = first.gains.events.map((e) => (e.kind === 'achievement' ? e.id : e.kind));
    expect(kinds).toEqual(expect.arrayContaining(['xp', 'rank', 'first-answer', 'apprentice']));
    expect(first.gains.events.find((e) => e.kind === 'rank')).toMatchObject({
      topic: 'sql',
      from: 0,
      rank: 1,
      session: 's1',
    });
    const again = recordAnswers(first.progress, [answer('a')], opts(DAY, { available: () => 1 }));
    expect(again.gains.events.filter((e) => e.kind === 'achievement')).toEqual([]);

    const rich = { ...first.progress, xp: 95 };
    const up = recordAnswers(rich, [answer('c')], opts());
    expect(up.gains.events).toContainEqual(expect.objectContaining({ kind: 'level', level: 2 }));
  });

  it('a session keeps one running XP total', () => {
    let p = emptyProgress();
    p = recordAnswers(p, [answer('a')], opts()).progress;
    p = recordAnswers(p, [answer('b')], opts()).progress;
    const xp = p.events.filter((e) => e.kind === 'xp');
    expect(xp).toHaveLength(1);
    expect(xp[0]).toMatchObject({ amount: 46 });
  });

  it('days in a row', () => {
    let p = emptyProgress();
    for (const d of [DAY, addDays(DAY, 1), addDays(DAY, 2)]) {
      p = recordAnswers(p, [answer(d)], opts(d)).progress;
    }
    expect(p.days).toMatchObject({ streak: 3, best: 3 });
    expect(currentStreak(p, addDays(DAY, 3))).toBe(3);
    expect(currentStreak(p, addDays(DAY, 4))).toBe(0);
    p = recordAnswers(p, [answer('x')], opts(addDays(DAY, 5))).progress;
    expect(p.days).toMatchObject({ streak: 1, best: 3 });
  });
});

describe('recording runs', () => {
  const run = (over: Partial<RunSummary> = {}): RunSummary => ({
    id: '2026-12-03T09:00:00.000Z',
    endedAt: '2026-12-03T09:20:00.000Z',
    outcome: 'offer',
    classId: 'data-engineer',
    seniority: 'senior',
    mode: 'written',
    pacing: 'interview',
    length: 'short',
    seed: 1,
    answered: 20,
    correct: 16,
    xp: 400,
    bestStreak: 11,
    floors: 7,
    composure: 8,
    panel: { ai: true, convinced: 3, of: 3 },
    ...over,
  });
  const ro = { now: at(DAY), available: () => 5 };

  it('adds the run XP and history, and unlocks run achievements', () => {
    const { progress, gains } = recordRun(emptyProgress(), run(), ro);
    expect(progress.xp).toBe(400);
    expect(progress.runs).toHaveLength(1);
    const ids = gains.events.flatMap((e) => (e.kind === 'achievement' ? [e.id] : []));
    expect(ids.sort()).toEqual(
      ['close-call', 'first-offer', 'on-fire', 'own-words', 'read-the-room', 'senior-offer'].sort(),
    );
    expect(
      gains.events.filter((e) => e.kind === 'level').map((e) => e.kind === 'level' && e.level),
    ).toEqual([2, 3]);
  });

  it('is recorded once', () => {
    const once = recordRun(emptyProgress(), run(), ro).progress;
    const twice = recordRun(once, run(), ro);
    expect(twice.progress).toBe(once);
    expect(twice.gains.events).toEqual([]);
  });

  it('a rejection unlocks no offer achievements', () => {
    const { progress } = recordRun(emptyProgress(), run({ outcome: 'rejected' }), ro);
    expect(progress.achievements['first-offer']).toBeUndefined();
    expect(progress.achievements['on-fire']).toBeDefined();
  });
});

describe('import and export', () => {
  it('round-trips, and drops broken parts instead of failing', () => {
    const p = recordAnswers(emptyProgress(), [answer('a'), answer('b')], opts()).progress;
    const file = JSON.parse(exportProgress(p, at(DAY)));
    file.progress.cards.broken = { box: 9 };
    file.progress.runs.push({ nope: true });
    const back = parseProgress(file)!;
    expect(Object.keys(back.cards).sort()).toEqual(['a', 'b']);
    expect(back.xp).toBe(p.xp);
    expect(back.totals).toEqual(p.totals);
    expect(back.runs).toHaveLength(0);
  });

  it('rejects things that are not progress', () => {
    expect(parseProgress(null)).toBeNull();
    expect(parseProgress({ schemaVersion: 1, meta: {} })).toBeNull();
    expect(parseProgress({ version: 2 })).toBeNull();
  });
});
