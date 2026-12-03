import { describe, expect, it } from 'vitest';
import { createRng } from '@/core/rng';
import type { Question } from '@/core/schema/question';
import {
  answerableAloud,
  mockFormat,
  pickMockQuestions,
  scorecard,
  transcriptMarkdown,
  type MockAnswer,
} from '@/core/mock/mock';
import { parseSettings, DEFAULT_SETTINGS } from '@/store/settings';
import { trackFor } from '@/ui/useGameAudio';

const open = (id: string, topic: string, difficulty = 3): Question =>
  ({
    id,
    type: 'open_explain',
    topics: [topic],
    difficulty,
    prompt: `Explain ${id}`,
    modelAnswer: 'Because.',
    rubric: [{ point: 'A point', keywords: [] }],
    explanation: 'Why.',
  }) as Question;

const choice = (id: string, topic: string): Question =>
  ({
    id,
    type: 'single_choice',
    topics: [topic],
    difficulty: 3,
    prompt: `Pick ${id}`,
    options: [{ text: 'a', correct: true }, { text: 'b' }],
    modelAnswer: 'a',
    rubric: [{ point: 'a', keywords: [] }],
    explanation: 'Why.',
  }) as Question;

describe('mock interview', () => {
  it('only asks questions you can answer in your own words', () => {
    expect(answerableAloud(open('o', 'sql'))).toBe(true);
    // A choice question with no written prompt still has options to pick: not for a mock.
    expect(answerableAloud({ ...choice('c', 'sql'), type: 'ordering' } as Question)).toBe(false);
    const fill = { ...open('f', 'sql'), type: 'fill_blank', accepted: ['x'] } as Question;
    expect(answerableAloud(fill)).toBe(false);
  });

  it('spreads questions over topics and never repeats one', () => {
    const pool = [
      ...Array.from({ length: 6 }, (_, i) => open(`sql-${i}`, 'sql')),
      open('spark-1', 'spark'),
      open('dbt-1', 'dbt'),
      { ...open('order', 'kafka'), type: 'ordering', items: ['a', 'b'] } as Question,
    ];
    const picked = pickMockQuestions(pool, createRng(7), {
      format: mockFormat('phone-screen'),
      seniority: 'mid',
      topicWeights: { sql: 3, spark: 1, dbt: 1, kafka: 5 },
    });
    expect(picked).toHaveLength(4);
    expect(new Set(picked.map((q) => q.id)).size).toBe(4);
    expect(picked.some((q) => q.id === 'order')).toBe(false);
    // With only one SQL question allowed before the others are tried, both others come up.
    expect(picked.map((q) => q.topics[0]).filter((t) => t !== 'sql')).toHaveLength(2);
  });

  it('turns answers into a hire signal, follow-ups at half weight', () => {
    const fmt = mockFormat('technical');
    const a = (score: number, extra: Partial<MockAnswer> = {}): MockAnswer => ({
      questionId: 'q',
      topics: ['sql'],
      score,
      correct: score >= 0.6,
      seconds: 300,
      ...extra,
    });
    expect(scorecard([a(1), a(0.9), a(0.8), a(1)], fmt).signal).toBe('strong-hire');
    expect(scorecard([a(1), a(0.7), a(0.5), a(0.6)], fmt).signal).toBe('hire');
    expect(scorecard([a(0.5), a(0.5), a(0.4), a(0.5)], fmt).signal).toBe('lean-no');
    expect(scorecard([a(0), a(0.2), a(0.3)], fmt).signal).toBe('no-hire');

    const withFollowUp = scorecard([a(1), a(0, { followUp: true })], fmt);
    expect(withFollowUp.score).toBeCloseTo(2 / 3);
    expect(withFollowUp.total).toBe(1);
    expect(withFollowUp.seconds).toBe(600);
    expect(withFollowUp.overBy).toBe(600 - 45 * 60);
  });

  it('writes a Markdown transcript', () => {
    const fmt = mockFormat('phone-screen');
    const card = scorecard(
      [{ questionId: 'q', topics: ['sql'], score: 0.5, correct: false, seconds: 60 }],
      fmt,
    );
    const md = transcriptMarkdown({
      title: 'Phone screen',
      interviewer: 'Staff Engineer',
      card,
      topicName: (t) => t.toUpperCase(),
      entries: [
        { prompt: 'Why?', answer: '', score: 0.5, modelAnswer: 'Because.', feedback: 'Vague.' },
        { prompt: 'And then?', answer: 'Then.', score: 1, followUp: true, modelAnswer: 'Then.' },
      ],
    });
    expect(md).toContain('# Phone screen');
    expect(md).toContain('**Lean no hire**');
    expect(md).toContain('## Question 1 (50%)');
    expect(md).toContain('_(no answer)_');
    expect(md).toContain('**Interviewer feedback**\n\nVague.');
    expect(md).toContain('## Follow-up (100%)');
    expect(md).toContain('- SQL: 50%');
  });
});

describe('settings', () => {
  it('falls back to defaults for anything missing or out of range', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(
      parseSettings({ musicVolume: 3, sfxVolume: 0, motion: 'reduce', textScale: 1.15 }),
    ).toEqual({
      musicVolume: DEFAULT_SETTINGS.musicVolume,
      sfxVolume: 0,
      motion: 'reduce',
      textScale: 1.15,
    });
    expect(parseSettings({ motion: 'wild', textScale: 9 })).toMatchObject({
      motion: 'system',
      textScale: 1,
    });
  });

  it('keeps music out of the screens where you need to think', () => {
    expect(trackFor('battle', false)).toBe('battle');
    expect(trackFor('battle', true)).toBe('panel');
    expect(trackFor('map', false)).toBe('map');
    expect(trackFor('study', false)).toBeNull();
    expect(trackFor('mock', false)).toBeNull();
    expect(trackFor('menu', false)).toBe('title');
  });
});
