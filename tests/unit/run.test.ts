import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createRng } from '@/core/rng';
import { Pack } from '@/core/schema/pack';
import { Question, type LeafQuestion } from '@/core/schema/question';
import type { ClassDef } from '@/core/schema/content';
import type { GradeResult } from '@/core/grading/grade';
import { stepsOf } from '@/core/question/flow';
import { generateMap, reachable } from '@/core/run/mapgen';
import {
  damageFor,
  hurtFor,
  monsterStats,
  panelistHp,
  timeLimit,
  timeoutHit,
} from '@/core/run/combat';
import { castCheck, eliminateTarget, emptyAids, spellCost } from '@/core/run/spells';
import { drawQuestion } from '@/core/run/questions';
import { currentQuestion, restHealFor, runReducer, startRun } from '@/core/run/run';
import { answersFromAction, runSummary } from '@/core/progress/fromRun';
import { buildRunContext, runTopicWeights } from '@/core/run/setup';
import { difficultyWeights, STAGES } from '@/core/run/balance';
import type { RunAction, RunConfig, RunContext, RunState } from '@/core/run/types';
import { EVENTS } from '@/core/run/data/events';
import { SOFT_SKILLS } from '@/core/run/data/softSkills';

const PACK = Pack.parse(
  JSON.parse(
    readFileSync(new URL('../fixtures/sample-takehome-pack.json', import.meta.url), 'utf8'),
  ),
);

const base = {
  modelAnswer: 'Model answer.',
  rubric: [
    { point: 'Point A', keywords: ['alpha'] },
    { point: 'Point B', keywords: ['beta'] },
    { point: 'Point C', keywords: ['gamma'] },
  ],
  explanation: 'Because.',
};
const single = (id: string, topics: string[], difficulty = 2) =>
  Question.parse({
    ...base,
    id,
    type: 'single_choice',
    topics,
    difficulty,
    prompt: `Question ${id}?`,
    options: [{ text: 'a' }, { text: 'b', correct: true }, { text: 'c' }, { text: 'd' }],
  });

/** A small bank: 6 topics × 5 difficulties of single-choice questions. */
const BANK_TOPICS = ['sql', 'airflow', 'spark', 'streaming', 'data-quality', 'testing'];
const BANK = BANK_TOPICS.flatMap((t) => [1, 2, 3, 4, 5].map((d) => single(`${t}-${d}`, [t], d)));

const CLS: ClassDef = {
  id: 'data-engineer',
  name: 'Data Engineer',
  guild: 'data-ai',
  blurb: 'x',
  topics: { sql: 3, airflow: 2, spark: 2, streaming: 2, 'data-quality': 2 },
  starterSpells: ['sql', 'airflow', 'spark', 'streaming'],
};
const REGISTRY = {
  coreTopics: ['testing', 'behavioral'],
  topics: BANK_TOPICS.map((id, i) => ({
    id,
    name: id.toUpperCase(),
    guild: 'data-ai' as const,
    description: 'x',
    spell: {
      name: `Spell ${id}`,
      effect: (['crit', 'time', 'eliminate', 'retry', 'clarify', 'shield'] as const)[i]!,
      flavor: 'f',
    },
  })),
};

function setup(over: Partial<RunConfig> = {}, pack: Pack | null = null) {
  const config: RunConfig = {
    seed: 1234,
    classId: 'data-engineer',
    seniority: 'mid',
    mode: 'choice',
    pacing: 'interview',
    length: 'short',
    spells: ['sql', 'airflow', 'spark', 'streaming'],
    ...over,
  };
  const ctx = buildRunContext({
    registry: REGISTRY,
    cls: CLS,
    pack,
    bankQuestions: BANK,
    mixBank: config.mixBank,
  });
  const weights = runTopicWeights(config, REGISTRY, CLS, undefined, pack);
  return { config, ctx, state: startRun(config, ctx, weights) };
}

const RIGHT: GradeResult = { score: 1, correct: true, notes: [] };
const WRONG: GradeResult = { score: 0, correct: false, notes: [] };

/** Plays a whole run with a fixed answering policy. Returns the final state and every action. */
function simulate(
  state: RunState,
  ctx: RunContext,
  answer: (leaf: LeafQuestion, n: number) => GradeResult,
  maxSteps = 2000,
) {
  let s = state;
  const actions: RunAction[] = [];
  const act = (a: RunAction) => {
    actions.push(a);
    s = runReducer(s, a, ctx);
  };
  let n = 0;
  for (let i = 0; i < maxSteps && s.status !== 'won' && s.status !== 'lost'; i++) {
    switch (s.status) {
      case 'map':
        act({ type: 'chooseNode', nodeId: reachable(s.map, s.nodeId)[0]!.id });
        break;
      case 'reward':
        act({ type: 'pickItem', itemId: s.reward!.items[0] ?? null });
        break;
      case 'shop':
        act({ type: 'leaveNode' });
        break;
      case 'rest':
        act({ type: 'rest' });
        act({ type: 'leaveNode' });
        break;
      case 'event':
        act({ type: 'eventChoice', choice: 0, bonusCorrect: true });
        act({ type: 'leaveNode' });
        break;
      case 'battle': {
        const enc = s.encounter!;
        if (enc.outcome !== 'fighting') {
          act({ type: 'endEncounter' });
          break;
        }
        if (enc.panel && !enc.panel.started) {
          act({ type: 'panelAi', ai: false });
          break;
        }
        if (enc.questionDone || enc.panel?.personaDone) {
          act({ type: 'nextQuestion' });
          break;
        }
        const q = currentQuestion(s, ctx)!;
        const steps =
          'steps' in q || 'followUp' in q
            ? stepsOf(q as Question)
            : [{ question: q as LeafQuestion, role: 'main' as const }];
        const results: GradeResult[] = [];
        for (const step of steps) {
          const r = answer(step.question, n++);
          results.push(r);
          act({
            type: 'answer',
            leaf: step.question,
            role: step.role,
            mode: s.config.mode,
            result: r,
          });
          if (s.encounter?.outcome !== 'fighting' || s.encounter.panel?.personaDone) break;
        }
        const correct = results.every((r) => r.correct);
        act({
          type: 'questionDone',
          questionId: enc.questionId ?? enc.adhoc!.id,
          result: { score: correct ? 1 : 0, correct, notes: [] },
        });
        break;
      }
    }
  }
  return { state: s, actions };
}

describe('rng', () => {
  it('resumes the same sequence from state()', () => {
    const a = createRng(42);
    a.next();
    a.next();
    const b = createRng(a.state());
    expect([a.next(), a.next(), a.int(1, 100)]).toEqual([b.next(), b.next(), b.int(1, 100)]);
  });
});

describe('map generation', () => {
  it('is deterministic from the seed', () => {
    expect(generateMap('standard', createRng(7))).toEqual(generateMap('standard', createRng(7)));
    expect(generateMap('standard', createRng(7))).not.toEqual(
      generateMap('standard', createRng(8)),
    );
  });

  for (const length of ['short', 'standard'] as const) {
    it(`builds a valid ${length} map for many seeds`, () => {
      const regular = STAGES[length].reduce((n, s) => n + s.floors, 0);
      for (let seed = 1; seed <= 60; seed++) {
        const map = generateMap(length, createRng(seed));
        expect(map.floors).toHaveLength(regular + 2);
        // First floor: only encounters; floor before the boss: rest + shop; then the panel.
        expect(map.floors[0]!.every((n) => n.type === 'encounter')).toBe(true);
        expect(
          map.floors
            .at(-2)!
            .map((n) => n.type)
            .sort(),
        ).toEqual(['coffee', 'shop']);
        expect(map.floors.at(-1)!.map((n) => n.type)).toEqual(['panel']);
        expect(map.floors.flat().some((n) => n.type === 'elite' && n.stage >= 1)).toBe(true);
        for (const row of map.floors.slice(0, -1)) {
          expect(row.length).toBeGreaterThanOrEqual(2);
          expect(row.length).toBeLessThanOrEqual(4);
        }
        // Every node is entered from the floor before and leads to the next one.
        map.floors.forEach((row, f) => {
          for (const node of row) {
            if (f < map.floors.length - 1) expect(node.next.length).toBeGreaterThan(0);
            if (f > 0) {
              expect(map.floors[f - 1]!.some((p) => p.next.includes(node.id))).toBe(true);
            }
          }
          // No crossing edges: sorted by source, targets never go back up.
          if (f < map.floors.length - 1) {
            const next = map.floors[f + 1]!;
            const edges = row.flatMap((a) =>
              a.next.map((id) => [a.col, next.find((b) => b.id === id)!.col] as const),
            );
            for (const [a1, b1] of edges)
              for (const [a2, b2] of edges) {
                if (a1 < a2) expect(b1).toBeLessThanOrEqual(b2);
              }
          }
        });
      }
    });
  }
});

describe('combat', () => {
  const leaf = single('x', ['sql'], 3) as LeafQuestion;
  const input = {
    leaf,
    role: 'main' as const,
    mode: 'choice' as const,
    result: RIGHT,
    streak: 0,
    crit: false,
    items: [] as string[],
    nodeType: 'encounter' as const,
  };

  it('scales with difficulty, streak, mode and crit', () => {
    expect(damageFor(input)).toBe(16);
    expect(damageFor({ ...input, streak: 2 })).toBe(20);
    expect(damageFor({ ...input, streak: 10 })).toBe(22);
    expect(damageFor({ ...input, mode: 'written' })).toBe(24);
    expect(damageFor({ ...input, mode: 'spoken' })).toBe(32);
    expect(damageFor({ ...input, crit: true })).toBe(32);
    expect(damageFor({ ...input, result: WRONG })).toBe(0);
  });

  it('scales a written answer by its rubric score, and softens the hit when partly right', () => {
    const partial = { score: 2 / 3, correct: true, notes: [] };
    expect(damageFor({ ...input, mode: 'written', result: partial })).toBe(16);
    const half = { score: 0.5, correct: false, notes: [] };
    expect(hurtFor({ attack: 10, leaf, mode: 'written', role: 'main', result: half })).toBe(5);
    expect(hurtFor({ attack: 10, leaf, mode: 'choice', role: 'main', result: WRONG })).toBe(10);
    expect(hurtFor({ attack: 10, leaf, mode: 'choice', role: 'followUp', result: WRONG })).toBe(5);
    expect(timeoutHit(10)).toBe(5);
  });

  it('applies item bonuses', () => {
    expect(damageFor({ ...input, mode: 'written', items: ['mechanical-keyboard'] })).toBe(27);
    expect(damageFor({ ...input, items: ['linter'], nodeType: 'code-review' })).toBe(24);
    expect(damageFor({ ...input, role: 'followUp' })).toBe(20);
  });

  it('gives longer timers for harder and written questions', () => {
    expect(timeLimit(leaf, 'choice', [], 'encounter')).toBe(60);
    expect(timeLimit(leaf, 'written', [], 'encounter')).toBe(130);
    expect(timeLimit(leaf, 'choice', [], 'incident')).toBe(45);
    expect(timeLimit(leaf, 'choice', ['headphones'], 'encounter')).toBe(75);
  });

  it('has the documented monster stats', () => {
    expect(monsterStats('normal', 0)).toEqual({ hp: 25, attack: 6 });
    expect(monsterStats('elite', 1)).toEqual({ hp: 53, attack: 11 });
    expect(monsterStats('panelist', 3)).toEqual({ hp: 30, attack: 8 });
    // A panelist takes about two strong answers in any mode; a live AI panel is at least Written.
    expect(panelistHp('choice', false)).toBe(30);
    expect(panelistHp('choice', true)).toBe(45);
    expect(panelistHp('written', false)).toBe(45);
    expect(panelistHp('spoken', true)).toBe(60);
  });

  it('shifts the difficulty mix for elites', () => {
    expect(difficultyWeights('mid', 0)).toEqual([1, 4, 4, 2, 0.3]);
    expect(difficultyWeights('mid', 1)).toEqual([1, 1, 4, 4, 2]);
  });
});

describe('spells', () => {
  const q = single('s', ['sql']) as LeafQuestion;

  it('eliminates wrong options only, and never the last wrong one', () => {
    const aids = emptyAids(q.id);
    const first = eliminateTarget(q, 'choice', aids);
    expect(first).toHaveProperty('option');
    const o1 = (first as { option: number }).option;
    expect(o1).not.toBe(1);
    const second = eliminateTarget(q, 'choice', { ...aids, eliminated: [o1] }) as {
      option: number;
    };
    expect([0, 2, 3]).toContain(second.option);
    expect(second.option).not.toBe(o1);
    // Two wrong options gone: the next cast reveals a key point instead.
    expect(eliminateTarget(q, 'choice', { ...aids, eliminated: [o1, second.option] })).toEqual({
      rubric: 0,
    });
  });

  it('reveals key points in written mode, leaving one hidden', () => {
    expect(eliminateTarget(q, 'written', emptyAids())).toEqual({ rubric: 0 });
    expect(eliminateTarget(q, 'written', { ...emptyAids(), rubricRevealed: [0, 1] })).toBeNull();
  });

  it('is free on its own topic', () => {
    const sql = { id: 'sql', name: 'S', effect: 'crit' as const, flavor: '', topic: 'sql' };
    expect(spellCost(sql, q)).toBe(0);
    expect(spellCost({ ...sql, topic: 'spark' }, q)).toBe(1);
    expect(spellCost(SOFT_SKILLS[0]!, q)).toBe(1);
  });

  it('casting spends focus, applies the effect and works once per question', () => {
    const { ctx, state } = setup({ length: 'practice' });
    const leaf = currentQuestion(state, ctx) as LeafQuestion;
    const duck = SOFT_SKILLS.find((s) => s.effect === 'eliminate')!;
    const s1 = runReducer(
      state,
      { type: 'castSpell', spellId: duck.id, leaf, mode: 'choice' },
      ctx,
    );
    expect(s1.focus).toBe(state.focus - 1);
    expect(s1.encounter!.aids.eliminated).toHaveLength(1);
    expect(castCheck(s1, duck, leaf, 'choice').ok).toBe(false);
    // Clarify needs a clarification.
    const clarify = SOFT_SKILLS.find((s) => s.effect === 'clarify')!;
    expect(castCheck(s1, clarify, leaf, 'choice')).toMatchObject({ ok: false });
  });

  it('retry is not available for written answers', () => {
    const { ctx, state } = setup({ length: 'practice', mode: 'written' });
    const leaf = currentQuestion(state, ctx) as LeafQuestion;
    const git = { id: 'git', name: 'git revert', effect: 'retry' as const, flavor: '' };
    expect(castCheck(state, git, leaf, 'written')).toMatchObject({ ok: false });
    expect(castCheck(state, git, leaf, 'choice')).toMatchObject({ ok: true });
  });
});

describe('question selection', () => {
  it('prefers the monster topics and never repeats until the pool runs out', () => {
    const { ctx, state } = setup({ length: 'practice' });
    const enc = state.encounter!;
    const rng = createRng(5);
    let s = state;
    const seen = new Set<string>([enc.questionId!]);
    for (let i = 0; i < BANK.length - 1; i++) {
      const q = drawQuestion(s, ctx, s.encounter!, rng)!;
      expect(seen.has(q.id)).toBe(false);
      seen.add(q.id);
      s = {
        ...s,
        seen: [...s.seen, q.id],
        encounter: { ...s.encounter!, asked: [...s.encounter!.asked, q.id] },
      };
    }
    // Pool exhausted: questions come back, missed ones first.
    const recycled = drawQuestion(
      { ...s, missed: ['spark-3'] },
      ctx,
      { ...s.encounter!, asked: [] },
      rng,
    );
    expect(recycled).not.toBeNull();
  });

  it('weights topics by class, core and spells', () => {
    const w = runTopicWeights({ spells: ['sql'] }, REGISTRY, CLS);
    expect(w.sql).toBe(9);
    expect(w.airflow).toBe(2);
    expect(w.testing).toBe(0.5);
  });

  it('uses only the pack in a pack run, and mixes the bank at a lower weight', () => {
    const only = setup({ spells: ['etl-elt'] }, PACK);
    expect(only.ctx.pool).toHaveLength(PACK.questions.length);
    const mixed = setup({ spells: ['etl-elt'], mixBank: true }, PACK);
    expect(mixed.ctx.pool.length).toBe(PACK.questions.length + BANK.length);
    expect(mixed.ctx.poolWeight!(BANK[0]!)).toBeLessThan(1);
    expect(mixed.ctx.poolWeight!(PACK.questions[0]!)).toBe(1);
    // Pack topics get spells even though they are not built-in topics.
    expect(only.ctx.spell('marketplace-metrics')?.name).toBe('Marketplace metrics');
  });

  it('recycles a 5-question pool without crashing', () => {
    const small = { ...PACK, questions: PACK.questions.slice(0, 5) };
    const { ctx, state } = setup({ spells: ['etl-elt'], seed: 99 }, small);
    const { state: end } = simulate(state, ctx, () => RIGHT);
    expect(end.status).toBe('won');
  });
});

describe('a whole run', () => {
  it('always-correct wins and always-wrong loses', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const win = setup({ seed });
      expect(simulate(win.state, win.ctx, () => RIGHT).state.status).toBe('won');
      const lose = setup({ seed });
      const end = simulate(lose.state, lose.ctx, () => WRONG).state;
      expect(end.status).toBe('lost');
      expect(end.composure).toBe(0);
    }
  });

  it('the same seed plays out the same run', () => {
    const a = setup({ seed: 77, length: 'standard' });
    const b = setup({ seed: 77, length: 'standard' });
    const policy = (_l: LeafQuestion, n: number) => (n % 3 === 0 ? WRONG : RIGHT);
    const ra = simulate(a.state, a.ctx, policy);
    const rb = simulate(b.state, b.ctx, policy);
    const strip = (s: RunState) => ({ ...s, startedAt: '', endedAt: '' });
    expect(strip(ra.state)).toEqual(strip(rb.state));
  });

  it('a written pack run reaches the panel and wins', () => {
    const { ctx, state } = setup({ spells: ['etl-elt'], mode: 'written' }, PACK);
    const { state: end, actions } = simulate(state, ctx, () => RIGHT);
    expect(end.status).toBe('won');
    expect(actions.some((a) => a.type === 'panelAi')).toBe(true);
    expect(end.results.length).toBeGreaterThan(5);
  });

  it('records missed questions and clears them when reviewed right', () => {
    const { ctx, state } = setup({ length: 'practice' });
    const id = state.encounter!.questionId!;
    let s = runReducer(state, { type: 'questionDone', questionId: id, result: WRONG }, ctx);
    expect(s.missed).toEqual([id]);
    s = runReducer(s, { type: 'questionDone', questionId: id, result: RIGHT }, ctx);
    expect(s.missed).toEqual([]);
  });

  it('a practice run is a single encounter', () => {
    const { ctx, state } = setup({ length: 'practice' });
    expect(state.status).toBe('battle');
    const end = simulate(state, ctx, () => RIGHT).state;
    expect(end.status).toBe('won');
  });
});

describe('encounter rules', () => {
  it('a shield blocks the next hit and a timeout costs half a hit once', () => {
    const { ctx, state } = setup({ length: 'practice' });
    const leaf = currentQuestion(state, ctx) as LeafQuestion;
    const shielded = { ...state, encounter: { ...state.encounter!, shield: true } };
    const s1 = runReducer(
      shielded,
      { type: 'answer', leaf, role: 'main', mode: 'choice', result: WRONG },
      ctx,
    );
    expect(s1.composure).toBe(state.composure);
    expect(s1.encounter!.shield).toBe(false);

    const t1 = runReducer(state, { type: 'timeout', leaf }, ctx);
    expect(t1.composure).toBe(state.composure - timeoutHit(state.encounter!.attack));
    const t2 = runReducer(t1, { type: 'timeout', leaf }, ctx);
    expect(t2.composure).toBe(t1.composure);
  });

  it('the Rubber Duck Plushie forgives the first wrong answer', () => {
    const { ctx, state } = setup({ length: 'practice' });
    const leaf = currentQuestion(state, ctx) as LeafQuestion;
    const s0 = { ...state, items: ['duck-plushie'] };
    const wrong: RunAction = { type: 'answer', leaf, role: 'main', mode: 'choice', result: WRONG };
    const s1 = runReducer(s0, wrong, ctx);
    expect(s1.composure).toBe(s0.composure);
    const s2 = runReducer(
      { ...s1, encounter: { ...s1.encounter!, questionDone: false } },
      wrong,
      ctx,
    );
    expect(s2.composure).toBeLessThan(s0.composure);
  });

  it('never mutates the input state', () => {
    const { ctx, state } = setup({ length: 'practice' });
    const copy = structuredClone(state);
    const leaf = currentQuestion(state, ctx) as LeafQuestion;
    runReducer(state, { type: 'answer', leaf, role: 'main', mode: 'choice', result: RIGHT }, ctx);
    expect(state).toEqual(copy);
  });
});

describe('nodes', () => {
  /** Puts the player just before a node of this type (from the first seed that has one). */
  function reach(type: string, over: Partial<RunConfig> = {}) {
    for (let seed = 1; seed < 400; seed++) {
      const { ctx, state } = setup({ seed, ...over });
      const floors = state.map.floors;
      for (let f = 1; f < floors.length; f++) {
        const target = floors[f]!.find((n) => n.type === type);
        if (!target) continue;
        const from = floors[f - 1]!.find((n) => n.next.includes(target.id))!;
        const s: RunState = { ...state, nodeId: from.id, status: 'map', encounter: null };
        return { ctx, state: runReducer(s, { type: 'chooseNode', nodeId: target.id }, ctx) };
      }
    }
    throw new Error(`no seed reaches ${type}`);
  }

  it('the Docs Library sells items for kudos', () => {
    const { ctx, state } = reach('shop');
    expect(state.status).toBe('shop');
    const offer = state.shop!.items[0]!;
    expect(runReducer(state, { type: 'buy', itemId: offer.id }, ctx)).toBe(state); // too poor
    const rich = { ...state, kudos: 200 };
    const s = runReducer(rich, { type: 'buy', itemId: offer.id }, ctx);
    expect(s.items).toContain(offer.id);
    expect(s.kudos).toBe(200 - offer.price);
    expect(runReducer(s, { type: 'buy', itemId: offer.id }, ctx)).toBe(s);
  });

  it('events apply their outcome once', () => {
    const { ctx, state } = reach('event');
    expect(state.status).toBe('event');
    const event = EVENTS.find((e) => e.id === state.event!.id)!;
    const bonus = event.choices[0]!.bonusQuestion;
    const s = runReducer(
      state,
      { type: 'eventChoice', choice: 0, bonusCorrect: bonus ? true : undefined },
      ctx,
    );
    expect(s.event!.outcome).toBeTruthy();
    expect(runReducer(s, { type: 'eventChoice', choice: 0, bonusCorrect: true }, ctx)).toBe(s);
    expect(runReducer(s, { type: 'leaveNode' }, ctx).status).toBe('map');
  });

  it('every event choice works on a fresh state', () => {
    const { ctx, state } = setup();
    for (const e of EVENTS) {
      e.choices.forEach((c) => {
        const s = structuredClone(state);
        const text = c.apply(
          s,
          { rng: createRng(1), poolTopics: ['sql'], topicName: (x) => x },
          true,
        );
        expect(text.length).toBeGreaterThan(5);
        expect(s.composure).toBeGreaterThan(0);
      });
    }
    void ctx;
  });
});

describe('the panel', () => {
  function toPanel(over: Partial<RunConfig> = {}) {
    const { ctx, state } = setup(over);
    const panelNode = state.map.floors.at(-1)![0]!;
    const before = state.map.floors.at(-2)![0]!;
    const s: RunState = {
      ...state,
      nodeId: before.id,
      status: 'map',
    };
    return { ctx, state: runReducer(s, { type: 'chooseNode', nodeId: panelNode.id }, ctx) };
  }

  it('waits for the AI choice, then interviews persona by persona', () => {
    const { ctx, state } = toPanel();
    expect(state.encounter!.kind).toBe('panel');
    expect(state.encounter!.questionId).toBeNull();
    const s = runReducer(state, { type: 'panelAi', ai: true }, ctx);
    expect(s.encounter!.panel!.ai).toBe(true);
    expect(s.encounter!.questionId).toBeTruthy();
    expect(s.encounter!.name).toBe('The Hiring Manager');
  });

  it('chains AI follow-ups (at most two), then gives up on an unconvinced persona', () => {
    const { ctx, state } = toPanel({ mode: 'written' });
    let s = runReducer(state, { type: 'panelAi', ai: true }, ctx);
    const seed = currentQuestion(s, ctx) as LeafQuestion;
    const partial = { score: 0.5, correct: false, notes: [] };
    const fu = (n: number): LeafQuestion =>
      ({
        ...seed,
        id: `fu-${n}`,
        type: 'open_explain',
        prompt: `Follow-up ${n}`,
      }) as LeafQuestion;
    const exchange = (leaf: LeafQuestion, role: 'main' | 'followUp', followUp?: LeafQuestion) => {
      s = runReducer(
        s,
        { type: 'answer', leaf, role, mode: 'written', result: partial, answerText: 'meh' },
        ctx,
      );
      if (followUp) s = runReducer(s, { type: 'panelFollowUp', question: followUp }, ctx);
      s = runReducer(s, { type: 'questionDone', questionId: leaf.id, result: partial }, ctx);
    };
    exchange(seed, 'main', fu(1));
    s = runReducer(s, { type: 'nextQuestion' }, ctx);
    expect(s.encounter!.adhoc?.prompt).toBe('Follow-up 1');
    exchange(s.encounter!.adhoc!, 'followUp', fu(2));
    s = runReducer(s, { type: 'nextQuestion' }, ctx);
    expect(s.encounter!.adhoc?.prompt).toBe('Follow-up 2');
    expect(s.encounter!.panel!.history).toHaveLength(2);
    const hpBefore = s.composure;
    exchange(s.encounter!.adhoc!, 'followUp', fu(3));
    // Third exchange without convincing them: a big hit, and they are done.
    expect(s.encounter!.panel!.personaDone).toBe('not-convinced');
    expect(s.composure).toBeLessThan(hpBefore - 8);
    s = runReducer(s, { type: 'nextQuestion' }, ctx);
    expect(s.encounter!.name).toBe('The Staff Engineer');
    expect(s.encounter!.panel!.history).toEqual([]);
  });

  it('falls back to authored questions when the AI fails', () => {
    const { ctx, state } = toPanel();
    let s = runReducer(state, { type: 'panelAi', ai: true }, ctx);
    s = runReducer(s, { type: 'panelAiFailed', message: 'rate limited' }, ctx);
    expect(s.encounter!.panel!.ai).toBe(false);
    expect(s.encounter!.panel!.aiError).toBe('rate limited');
    expect(
      runReducer(
        s,
        { type: 'panelFollowUp', question: currentQuestion(s, ctx) as LeafQuestion },
        ctx,
      ),
    ).toBe(s);
  });

  it("a pack's boss replaces the Bar Raiser", () => {
    const { ctx } = setup({ spells: ['etl-elt'] }, PACK);
    expect(ctx.packBoss?.name).toBe(PACK.meta.boss!.name);
  });
});

describe('mastery and perks (M6)', () => {
  const cast = (s: RunState, ctx: RunContext, spellId: string) => {
    const leaf = currentQuestion(s, ctx) as LeafQuestion;
    return runReducer(s, { type: 'castSpell', spellId, leaf, mode: 'choice' }, ctx);
  };

  it('spells grow with the rank their topic had at the start of the run', () => {
    const ranks = { sql: 4, airflow: 2, spark: 3, testing: 3 };
    const { ctx, state } = setup({ length: 'practice', spellRanks: ranks });
    const base = setup({ length: 'practice' });
    // Crit (sql): ×3 at Master instead of ×2.
    const crit = cast(state, ctx, 'sql');
    expect(crit.encounter!.critPower).toBe(3);
    const leaf = currentQuestion(state, ctx) as LeafQuestion;
    // The damage dealt, from the animation cue (HP can't go below 0).
    const hit = (s: RunState) =>
      runReducer(
        s,
        { type: 'answer', leaf, role: 'main', mode: 'choice', result: RIGHT },
        ctx,
      ).encounter!.fx.findLast((f) => f.kind === 'hit')!.amount!;
    const baseCrit = cast(base.state, base.ctx, 'sql');
    expect(hit(crit) / hit(baseCrit)).toBeCloseTo(1.5, 1);
    // Time (airflow): +5 s per rank.
    expect(cast(state, ctx, 'airflow').encounter!.aids.extraTime).toBe(40);
    // Eliminate (spark) at Expert removes two wrong options.
    expect(cast(state, ctx, 'spark').encounter!.aids.eliminated).toHaveLength(2);
    expect(cast(base.state, base.ctx, 'spark').encounter!.aids.eliminated).toHaveLength(1);
    // Shield (testing) at Expert restores Composure when it blocks.
    const hurt = { ...cast(state, ctx, 'testing'), composure: 30 };
    const blocked = runReducer(
      hurt,
      { type: 'answer', leaf, role: 'main', mode: 'choice', result: WRONG },
      ctx,
    );
    expect(blocked.composure).toBe(35);
    expect(blocked.encounter!.shieldHeal).toBe(0);
  });

  it('résumé perks change the start of a run, never its map', () => {
    const perks = ['side-project', 'morning-run', 'good-sleep', 'conference-talk'];
    const plain = setup({ seed: 77 }).state;
    const { state } = setup({ seed: 77, perks });
    expect(state.map).toEqual(plain.map);
    expect(state.kudos).toBe(15);
    expect([state.composure, state.maxComposure]).toEqual([60, 60]);
    expect([state.focus, state.maxFocus]).toEqual([4, 4]);
    const referred = setup({ seed: 77, perks: ['referral'] }).state;
    expect(referred.map).toEqual(plain.map);
    expect(referred.items).toHaveLength(1);
    expect(restHealFor(state)).toBe(0.3);
    expect(restHealFor(setup({ perks: ['barista'] }).state)).toBe(0.45);
  });

  it('tracks every pool question a run answers, and summarises the run', () => {
    const { ctx, state } = setup({ seed: 5 });
    const { actions } = simulate(state, ctx, (_l, n) => (n % 4 === 3 ? WRONG : RIGHT));
    let s = state;
    let tracked = 0;
    for (const a of actions) {
      const next = runReducer(s, a, ctx);
      tracked += answersFromAction(s, next, a, ctx).length;
      s = next;
    }
    const reviews = actions.filter((a) => a.type === 'reviewDone' || a.type === 'eventChoice');
    expect(tracked).toBeGreaterThanOrEqual(s.results.length);
    expect(tracked).toBeLessThanOrEqual(s.results.length + reviews.length);
    const summary = runSummary(s);
    expect(summary).toMatchObject({
      id: s.startedAt,
      answered: s.results.length,
      xp: s.xp,
      outcome: s.status === 'won' ? 'offer' : 'rejected',
    });
  });
});
