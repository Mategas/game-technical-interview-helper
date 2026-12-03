import { describe, expect, it } from 'vitest';
import { Question, type LeafQuestion } from '@/core/schema/question';
import type { Pack } from '@/core/schema/pack';
import {
  aggregate,
  displayOrder,
  effectiveMode,
  inputKindFor,
  promptFor,
  stepsOf,
} from '@/core/question/flow';
import { studyListMarkdown } from '@/core/question/studyList';
import { questionsFor, sourcesFor } from '@/core/content/loader';

const base = {
  topics: ['sql'],
  difficulty: 2,
  prompt: 'Which of these is right?',
  modelAnswer: 'Model answer.',
  rubric: [
    { point: 'Point A', keywords: ['a1'] },
    { point: 'Point B', keywords: ['b1'] },
  ],
  explanation: 'Because.',
};
const q = (extra: object) => Question.parse({ ...base, id: 'q1', ...extra });
const leaf = (extra: object) => q(extra) as LeafQuestion;

const single = {
  type: 'single_choice',
  options: [{ text: 'x' }, { text: 'y', correct: true }, { text: 'z' }],
};
const ordering = { type: 'ordering', items: ['one', 'two', 'three', 'four'] };

describe('inputKindFor / promptFor / effectiveMode', () => {
  it('uses the type input in choice mode and free text otherwise', () => {
    expect(inputKindFor(leaf(single), 'choice')).toBe('choice');
    expect(inputKindFor(leaf(single), 'written')).toBe('rubric');
    expect(inputKindFor(leaf(single), 'spoken')).toBe('rubric');
  });

  it('always answers open questions in words and blanks in the blank box', () => {
    expect(inputKindFor(leaf({ type: 'open_explain' }), 'choice')).toBe('rubric');
    expect(inputKindFor(leaf({ type: 'fill_blank', accepted: ['having'] }), 'spoken')).toBe('fill');
  });

  it('keeps ordering/matching as choice in written mode unless there is a writtenPrompt', () => {
    expect(inputKindFor(leaf(ordering), 'written')).toBe('choice');
    expect(
      inputKindFor(leaf({ ...ordering, writtenPrompt: 'Describe the steps' }), 'written'),
    ).toBe('rubric');
  });

  it('shows the written prompt only for free-text answers', () => {
    const l = leaf({ ...single, writtenPrompt: 'Explain why y' });
    expect(promptFor(l, 'choice')).toBe('Which of these is right?');
    expect(promptFor(l, 'rubric')).toBe('Explain why y');
  });

  it('drops the multiplier when a question falls back to picking', () => {
    expect(effectiveMode(leaf(ordering), 'spoken')).toBe('choice');
    expect(effectiveMode(leaf(single), 'spoken')).toBe('spoken');
    expect(effectiveMode(leaf({ type: 'open_explain' }), 'choice')).toBe('written');
    expect(effectiveMode(leaf({ type: 'fill_blank', accepted: ['x'] }), 'spoken')).toBe('written');
  });
});

describe('displayOrder', () => {
  it('is a deterministic permutation for a seed', () => {
    const l = leaf(single);
    const a = displayOrder(l, 42);
    expect([...a].sort()).toEqual([0, 1, 2]);
    expect(displayOrder(l, 42)).toEqual(a);
  });

  it('never starts an ordering question already solved', () => {
    const l = leaf(ordering);
    for (let seed = 0; seed < 200; seed++) {
      const order = displayOrder(l, seed);
      expect(order).not.toEqual([0, 1, 2, 3]);
      expect([...order].sort()).toEqual([0, 1, 2, 3]);
    }
  });
});

describe('stepsOf / aggregate', () => {
  const r = (score: number, correct = score >= 0.999) => ({ score, correct, notes: [] });

  it('expands follow-ups and scenarios', () => {
    const withFollowUp = q({ ...single, followUp: { ...base, id: 'q1-f', type: 'open_explain' } });
    expect(stepsOf(withFollowUp).map((s) => s.role)).toEqual(['main', 'followUp']);
    expect(stepsOf(withFollowUp)[0]!.question).not.toHaveProperty('followUp');

    const scenario = q({
      type: 'scenario',
      prompt: 'Incident!',
      steps: [
        { ...base, id: 's1', ...single },
        { ...base, id: 's2', type: 'open_explain' },
      ],
    });
    expect(stepsOf(scenario).map((s) => s.question.id)).toEqual(['s1', 's2']);
  });

  it('treats follow-ups as a bonus that cannot fail the question', () => {
    const steps = stepsOf(q({ ...single, followUp: { ...base, id: 'f', type: 'open_explain' } }));
    const agg = aggregate(steps, [r(1), r(0)]);
    expect(agg.correct).toBe(true);
    expect(agg.score).toBe(0.5);
    expect(aggregate(steps, [r(0), r(1)]).correct).toBe(false);
  });

  it('passes a scenario when enough steps are right', () => {
    const steps = stepsOf(
      q({
        type: 'scenario',
        prompt: 'Incident!',
        steps: ['a', 'b', 'c'].map((id) => ({ ...base, id, ...single })),
      }),
    );
    expect(aggregate(steps, [r(1), r(1), r(0)]).correct).toBe(true);
    expect(aggregate(steps, [r(1), r(0), r(0)]).correct).toBe(false);
  });
});

describe('studyListMarkdown', () => {
  it('groups missed questions by topic with model answers and key points', () => {
    const md = studyListMarkdown(
      [q({ ...single, references: [{ title: 'Docs', url: 'https://example.com/docs' }] })],
      (id) => id.toUpperCase(),
    );
    expect(md).toContain('## SQL');
    expect(md).toContain('**Say it like this:** Model answer.');
    expect(md).toContain('- Point A');
    expect(md).toContain('[Docs](https://example.com/docs)');
  });
});

describe('loader helpers', () => {
  const pack = (id: string, questions: Question[]): Pack => ({
    schemaVersion: 1,
    meta: {
      id,
      title: id,
      description: '',
      roles: [],
      source: 'builtin',
      topics: [{ id: 'sql', name: 'SQL' }],
    },
    questions,
  });

  it('finds the topic files that hold a topic, including cross-tagged questions', () => {
    const index = { topicSources: { sql: ['sql'], 'data-modeling': ['data-modeling', 'sql'] } };
    expect(sourcesFor(index, ['data-modeling'])).toEqual(['data-modeling', 'sql']);
    expect(sourcesFor(index, ['nope'])).toEqual([]);
  });

  it('filters by topic and de-duplicates by id', () => {
    const a = q({ ...single, id: 'a', topics: ['sql', 'data-modeling'] });
    const b = q({ ...single, id: 'b', topics: ['spark'] });
    const out = questionsFor([pack('p1', [a, b]), pack('p2', [a])], ['data-modeling']);
    expect(out.map((x) => x.id)).toEqual(['a']);
  });
});
