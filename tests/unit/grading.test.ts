import { describe, expect, it } from 'vitest';
import { Question, type LeafQuestion } from '@/core/schema/question';
import { gradeResponse, isFillBlankMatch } from '@/core/grading/grade';
import { keywordCoverage, rubricScore } from '@/core/grading/keywordRubric';
import { createRng, hashString } from '@/core/rng';
import { selectQuestions } from '@/core/content/selector';

const base = {
  topics: ['sql'],
  difficulty: 2,
  prompt: 'p',
  modelAnswer: 'm',
  rubric: [
    { point: 'a', keywords: ['idempotent'] },
    { point: 'b', keywords: ['merge', 'upsert'] },
  ],
  explanation: 'e',
};
const leaf = (q: object) => Question.parse({ ...base, id: 'q', ...q }) as LeafQuestion;

describe('gradeResponse', () => {
  it('grades single choice by original option index', () => {
    const q = leaf({
      type: 'single_choice',
      options: [{ text: 'x' }, { text: 'y', correct: true }],
    });
    expect(gradeResponse(q, { kind: 'single_choice', selected: 1 }).correct).toBe(true);
    expect(gradeResponse(q, { kind: 'single_choice', selected: 0 }).correct).toBe(false);
  });

  it('gives partial credit on multi choice and penalises wrong picks', () => {
    const q = leaf({
      type: 'multi_choice',
      options: [{ text: 'a', correct: true }, { text: 'b', correct: true }, { text: 'c' }],
    });
    expect(gradeResponse(q, { kind: 'multi_choice', selected: [0, 1] })).toMatchObject({
      score: 1,
      correct: true,
    });
    expect(gradeResponse(q, { kind: 'multi_choice', selected: [0] }).score).toBe(0.5);
    expect(gradeResponse(q, { kind: 'multi_choice', selected: [0, 2] }).score).toBe(0);
  });

  it('grades spot-the-bug lines and fix', () => {
    const q = leaf({
      type: 'spot_the_bug',
      code: { language: 'python', source: 'a\nb\nc' },
      bugLines: [2],
      fix: { options: [{ text: 'f1', correct: true }, { text: 'f2' }] },
    });
    expect(gradeResponse(q, { kind: 'spot_the_bug', lines: [2], fix: 0 }).correct).toBe(true);
    expect(gradeResponse(q, { kind: 'spot_the_bug', lines: [2], fix: 1 }).score).toBe(0.5);
    expect(gradeResponse(q, { kind: 'spot_the_bug', lines: [1], fix: 0 }).score).toBe(0.5);
  });

  it('grades diagram nodes', () => {
    const q = leaf({
      type: 'diagram_review',
      diagram: { mermaid: 'flowchart LR\n A --> B --> C' },
      faultyNodes: ['B'],
    });
    expect(gradeResponse(q, { kind: 'diagram_review', nodes: ['B'] }).correct).toBe(true);
    expect(gradeResponse(q, { kind: 'diagram_review', nodes: ['A', 'B'] }).score).toBe(0.5);
  });

  it('grades ordering and matching by position', () => {
    const o = leaf({ type: 'ordering', items: ['1', '2', '3', '4'] });
    expect(gradeResponse(o, { kind: 'ordering', order: [0, 1, 2, 3] }).correct).toBe(true);
    expect(gradeResponse(o, { kind: 'ordering', order: [0, 1, 3, 2] }).score).toBe(0.5);
    const m = leaf({
      type: 'matching',
      pairs: [
        { left: 'a', right: '1' },
        { left: 'b', right: '2' },
        { left: 'c', right: '3' },
      ],
    });
    expect(gradeResponse(m, { kind: 'matching', assignment: [0, 1, 2] }).correct).toBe(true);
    expect(gradeResponse(m, { kind: 'matching', assignment: [1, 0, 2] }).score).toBeCloseTo(1 / 3);
  });

  it('matches fill-blank answers leniently', () => {
    expect(isFillBlankMatch(' Having ', ['HAVING'])).toBe(true);
    expect(isFillBlankMatch('`watermark`', ['watermark'])).toBe(true);
    expect(isFillBlankMatch('watermrk', ['watermark'])).toBe(true);
    expect(isFillBlankMatch('where', ['HAVING'])).toBe(false);
    expect(isFillBlankMatch('', ['x'])).toBe(false);
  });

  it('grades rubric answers with a pass threshold', () => {
    const q = leaf({ type: 'open_explain' });
    expect(
      gradeResponse(q, { kind: 'rubric', text: '', covered: [true, true], gradedBy: 'self' }),
    ).toMatchObject({ correct: true, score: 1 });
    expect(
      gradeResponse(q, { kind: 'rubric', text: '', covered: [true, false], gradedBy: 'self' })
        .correct,
    ).toBe(false);
  });
});

describe('keywordCoverage', () => {
  const rubric = [
    { point: 'idempotency', keywords: ['idempotent', 'same result'] },
    { point: 'merge', keywords: ['merge', 'upsert'] },
    { point: 'count', keywords: ['3'] },
  ];
  it('pre-ticks points whose keywords appear', () => {
    expect(keywordCoverage('Make it IDEMPOTENT with an Upsert.', rubric)).toEqual([
      true,
      true,
      false,
    ]);
  });
  it('matches short keywords as whole words only', () => {
    expect(keywordCoverage('it returns 3 rows', rubric)[2]).toBe(true);
    expect(keywordCoverage('it returns 30 rows', rubric)[2]).toBe(false);
  });
  it('scores coverage', () => {
    expect(rubricScore([true, false, true, true])).toBe(0.75);
    expect(rubricScore([])).toBe(0);
  });
});

describe('rng + selector', () => {
  it('is deterministic for a seed', () => {
    const a = createRng(42);
    const b = createRng(42);
    expect([a.next(), a.next()]).toEqual([b.next(), b.next()]);
    expect(createRng(1).shuffle([1, 2, 3, 4, 5])).toEqual(createRng(1).shuffle([1, 2, 3, 4, 5]));
    expect(hashString('abc')).toBe(hashString('abc'));
  });

  const pool = Array.from({ length: 30 }, (_, i) =>
    Question.parse({
      ...base,
      id: `q${i}`,
      topics: [i % 2 ? 'sql' : 'spark'],
      difficulty: (i % 5) + 1,
      type: 'true_false',
      answer: true,
    }),
  );

  it('respects topic filters, difficulty weights, exclusions and count', () => {
    const picked = selectQuestions(pool, createRng(7), {
      topicWeights: { sql: 1 },
      difficultyWeights: [0, 1, 0, 0, 0],
      count: 10,
      exclude: new Set(['q1']),
    });
    expect(picked.every((q) => q.topics.includes('sql') && q.difficulty === 2)).toBe(true);
    expect(new Set(picked.map((q) => q.id)).size).toBe(picked.length);
    expect(picked.some((q) => q.id === 'q1')).toBe(false);
  });

  it('falls back to any difficulty when the tier is empty', () => {
    const picked = selectQuestions(pool, createRng(7), {
      topicWeights: { spark: 1 },
      difficultyWeights: [0, 0, 0, 0, 0],
      count: 3,
    });
    expect(picked).toHaveLength(3);
  });
});
