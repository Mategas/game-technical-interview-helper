import { describe, expect, it } from 'vitest';
import { Question } from '@/core/schema/question';
import { validatePackLenient, slugify, humanise } from '@/core/schema/pack';
import { packJsonSchema } from '@/core/schema/jsonschema';
import { normaliseQuestionFile } from '@/core/content/normalise';

const base = {
  topics: ['sql'],
  difficulty: 2,
  prompt: 'p',
  modelAnswer: 'm',
  rubric: [{ point: 'x', keywords: ['x'] }],
  explanation: 'e',
};

describe('Question schema', () => {
  it('accepts a valid single choice question', () => {
    const r = Question.safeParse({
      ...base,
      id: 'q1',
      type: 'single_choice',
      options: [{ text: 'a', correct: true }, { text: 'b' }],
    });
    expect(r.success).toBe(true);
  });

  it('rejects single choice with two correct options', () => {
    const r = Question.safeParse({
      ...base,
      id: 'q1',
      type: 'single_choice',
      options: [
        { text: 'a', correct: true },
        { text: 'b', correct: true },
      ],
    });
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toContain('exactly 1 correct');
  });

  it('rejects multi choice where every option is correct', () => {
    const r = Question.safeParse({
      ...base,
      id: 'q1',
      type: 'multi_choice',
      options: [
        { text: 'a', correct: true },
        { text: 'b', correct: true },
      ],
    });
    expect(r.success).toBe(false);
  });

  it('rejects bug lines past the end of the code', () => {
    const r = Question.safeParse({
      ...base,
      id: 'q1',
      type: 'spot_the_bug',
      code: { language: 'python', source: 'a = 1\nb = 2\n' },
      bugLines: [3],
    });
    expect(r.success).toBe(false);
  });

  it('checks faulty diagram nodes exist', () => {
    const diagram = { mermaid: 'flowchart LR\n  A --> B' };
    expect(
      Question.safeParse({ ...base, id: 'q', type: 'diagram_review', diagram, faultyNodes: ['B'] })
        .success,
    ).toBe(true);
    expect(
      Question.safeParse({ ...base, id: 'q', type: 'diagram_review', diagram, faultyNodes: ['Z'] })
        .success,
    ).toBe(false);
  });

  it('rejects a diagram_review that asks for a missing step but only offers clickable nodes', () => {
    const diagram = { mermaid: 'flowchart LR\n  A --> B' };
    const q = { ...base, id: 'q', type: 'diagram_review', diagram, faultyNodes: ['B'] };
    for (const prompt of [
      'Which step is missing between B and C?',
      "What's missing from this pipeline?",
      'Find the missing stage.',
    ]) {
      expect(Question.safeParse({ ...q, prompt }).success).toBe(false);
    }
    // A missing step is fine with options, and "missing" about something else is fine with nodes.
    const options = [{ text: 'Soak the stakes', correct: true }, { text: 'Dry the base' }];
    expect(
      Question.safeParse({
        ...q,
        faultyNodes: undefined,
        options,
        prompt: 'Which step is missing?',
      }).success,
    ).toBe(true);
    expect(
      Question.safeParse({ ...q, prompt: 'Events go missing downstream. Which step is wrong?' })
        .success,
    ).toBe(true);
  });

  it('coerces numeric keywords and fill-blank answers to strings', () => {
    const r = Question.parse({
      ...base,
      id: 'q',
      type: 'fill_blank',
      accepted: [42],
      rubric: [{ point: 'p', keywords: [2] }],
    });
    expect(r.type === 'fill_blank' && r.accepted).toEqual(['42']);
    expect(r.type !== 'scenario' && r.rubric[0]!.keywords).toEqual(['2']);
  });

  it('accepts a scenario with leaf steps and rejects nested scenarios', () => {
    const step = { ...base, id: 's1', type: 'true_false', answer: true };
    const scenario = {
      id: 'sc',
      type: 'scenario',
      topics: ['sql'],
      difficulty: 3,
      prompt: 'ctx',
      steps: [step, { ...step, id: 's2' }],
    };
    expect(Question.safeParse(scenario).success).toBe(true);
    expect(Question.safeParse({ ...scenario, steps: [scenario, step] }).success).toBe(false);
  });
});

describe('validatePackLenient', () => {
  const good = { ...base, id: 'g1', type: 'true_false', answer: false };
  const bad = { ...base, id: 'b1', type: 'single_choice', options: [{ text: 'only' }] };

  it('keeps valid questions and reports the broken ones', () => {
    const r = validatePackLenient({
      schemaVersion: 1,
      meta: { id: 'my-pack', title: 'My pack', topics: [{ id: 'sql', name: 'SQL' }] },
      questions: [good, bad, { ...good, id: 'g2' }],
    });
    expect(r.fatal).toEqual([]);
    expect(r.pack?.questions.map((q) => q.id)).toEqual(['g1', 'g2']);
    expect(r.rejected).toHaveLength(1);
    expect(r.rejected[0]!.id).toBe('b1');
  });

  it('adds topics referenced by questions but missing from meta, and fixes the pack id', () => {
    const r = validatePackLenient({
      meta: { id: 'Not A Slug', title: 'Take-home: Fraud Pipeline', topics: [] },
      questions: [{ ...good, topics: ['fraud-domain'] }],
    });
    expect(r.pack?.meta.id).toBe('take-home-fraud-pipeline');
    expect(r.pack?.meta.topics.map((t) => t.id)).toEqual(['fraud-domain']);
  });

  it('rejects duplicate ids and reports fatal errors when nothing is usable', () => {
    expect(validatePackLenient({ questions: [good, good] }).rejected[0]!.errors[0]).toContain(
      'duplicate',
    );
    expect(validatePackLenient({ questions: [bad] }).fatal.length).toBeGreaterThan(0);
    expect(validatePackLenient('nope').fatal.length).toBeGreaterThan(0);
  });
});

describe('helpers', () => {
  it('slugifies and humanises', () => {
    expect(slugify('  Hello, World! ')).toBe('hello-world');
    expect(humanise('data-modeling')).toBe('Data Modeling');
    expect(humanise('sql')).toBe('SQL');
  });

  it('produces a JSON schema for packs', () => {
    const schema = packJsonSchema();
    const text = JSON.stringify(schema);
    expect(text).toContain('single_choice');
    expect(text).toContain('modelAnswer');
  });

  it('applies file-level topic defaults, including scenario steps', () => {
    const r = normaliseQuestionFile({
      topic: 'sql',
      questions: [
        { ...base, topics: undefined, id: 'a', type: 'true_false', answer: true },
        {
          id: 'sc',
          type: 'scenario',
          difficulty: 3,
          prompt: 'x',
          steps: [
            {
              ...base,
              topics: undefined,
              difficulty: undefined,
              id: 's1',
              type: 'true_false',
              answer: true,
            },
            { ...base, topics: undefined, id: 's2', type: 'true_false', answer: false },
          ],
        },
      ],
    });
    expect(r.errors).toEqual([]);
    expect(r.questions[0]!.topics).toEqual(['sql']);
    const sc = r.questions[1]!;
    expect(sc.type === 'scenario' && sc.steps[0]!.difficulty).toBe(3);
  });
});
