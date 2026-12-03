import { selectQuestions } from '../content/selector';
import { inputKindFor } from '../question/flow';
import type { Rng } from '../rng';
import type { Seniority } from '../schema/pack';
import type { Question, QuestionType } from '../schema/question';
import { difficultyWeights } from '../run/balance';

/**
 * Mock Interview: a straight interview with no game on top. A fixed number of questions,
 * answered in your own words against a clock, with feedback held until the end if you like,
 * and a scorecard like an interviewer's write-up.
 */

export type MockFormatId = 'phone-screen' | 'technical' | 'system-design';

export interface MockFormat {
  id: MockFormatId;
  name: string;
  desc: string;
  questions: number;
  minutes: number;
  /** Difficulty tiers above the chosen level. */
  shift: number;
  typeWeights: Partial<Record<QuestionType, number>>;
  /** Questions from these topics come up more. */
  preferTopics?: string[];
}

export const MOCK_FORMATS: MockFormat[] = [
  {
    id: 'phone-screen',
    name: 'Phone screen',
    desc: '4 questions in about 20 minutes. Fundamentals, quick and broad.',
    questions: 4,
    minutes: 20,
    shift: -1,
    typeWeights: { open_explain: 2, scenario: 0.3 },
  },
  {
    id: 'technical',
    name: 'Technical round',
    desc: '6 questions in about 45 minutes, across your topics.',
    questions: 6,
    minutes: 45,
    shift: 0,
    typeWeights: { spot_the_bug: 1.5, scenario: 1.5 },
  },
  {
    id: 'system-design',
    name: 'Design deep dive',
    desc: '3 big questions in about 45 minutes, with follow-ups. Trade-offs and scale.',
    questions: 3,
    minutes: 45,
    shift: 1,
    typeWeights: { scenario: 4, diagram_review: 2, open_explain: 2 },
    preferTopics: ['system-design', 'data-system-design', 'solutions-architecture'],
  },
];

export const mockFormat = (id: MockFormatId) => MOCK_FORMATS.find((f) => f.id === id)!;

/** Every part is answered in your own words, like in a real interview (no options, no blanks). */
export function answerableAloud(q: Question): boolean {
  const leaves = q.type === 'scenario' ? q.steps : [q];
  return leaves.every((l) => inputKindFor(l, 'written') === 'rubric');
}

/** Draws the interview's questions: spoken-answerable, spread over topics, at the right level. */
export function pickMockQuestions(
  pool: readonly Question[],
  rng: Rng,
  opts: {
    format: MockFormat;
    seniority: Seniority;
    topicWeights: Record<string, number>;
    /** Spaced repetition and the like. */
    weight?: (q: Question) => number;
  },
): Question[] {
  const { format } = opts;
  const prefer = new Set(format.preferTopics ?? []);
  const usable = pool.filter(answerableAloud);
  const picked: Question[] = [];
  const usedTopics = new Map<string, number>();
  // One at a time, so the same topic doesn't come up twice while others are left.
  while (picked.length < format.questions) {
    const next = selectQuestions(usable, rng, {
      topicWeights: opts.topicWeights,
      difficultyWeights: difficultyWeights(opts.seniority, format.shift),
      typeWeights: format.typeWeights,
      count: 1,
      exclude: new Set(picked.map((q) => q.id)),
      weight: (q) =>
        ((opts.weight?.(q) ?? 1) * (q.topics.some((t) => prefer.has(t)) ? 4 : 1)) /
        (1 + 3 * Math.max(0, ...q.topics.map((t) => usedTopics.get(t) ?? 0))),
    })[0];
    if (!next) break;
    picked.push(next);
    for (const t of next.topics) usedTopics.set(t, (usedTopics.get(t) ?? 0) + 1);
  }
  return picked;
}

export type HireSignal = 'strong-hire' | 'hire' | 'lean-no' | 'no-hire';

export const HIRE_SIGNALS: Record<
  HireSignal,
  { label: string; tone: 'good' | 'warn' | 'bad'; desc: string }
> = {
  'strong-hire': {
    label: 'Strong hire',
    tone: 'good',
    desc: 'Clear, complete answers. You would likely move on to the next round.',
  },
  hire: {
    label: 'Hire',
    tone: 'good',
    desc: 'Solid overall, with a gap or two an interviewer would note.',
  },
  'lean-no': {
    label: 'Lean no hire',
    tone: 'warn',
    desc: 'Some good answers, but too many key points were missing.',
  },
  'no-hire': {
    label: 'No hire',
    tone: 'bad',
    desc: 'Most answers missed what the interviewer was looking for. Review and try again.',
  },
};

export interface MockAnswer {
  questionId: string;
  topics: string[];
  /** 0..1 */
  score: number;
  correct: boolean;
  /** A follow-up the interviewer asked (it counts, at half weight). */
  followUp?: boolean;
  seconds: number;
}

export interface Scorecard {
  /** 0..1, follow-ups at half weight. */
  score: number;
  signal: HireSignal;
  passed: number;
  total: number;
  /** Seconds used, and over the format's budget (negative = under). */
  seconds: number;
  overBy: number;
  byTopic: { topic: string; score: number; n: number }[];
}

export function scorecard(answers: readonly MockAnswer[], format: MockFormat): Scorecard {
  const main = answers.filter((a) => !a.followUp);
  let wSum = 0;
  let sSum = 0;
  for (const a of answers) {
    const w = a.followUp ? 0.5 : 1;
    wSum += w;
    sSum += w * a.score;
  }
  const score = wSum ? sSum / wSum : 0;
  const passed = main.filter((a) => a.correct).length;
  const passRate = main.length ? passed / main.length : 0;
  // A strong hire needs a high average and most answers passing; one bad answer is survivable.
  const signal: HireSignal =
    score >= 0.8 && passRate >= 0.75
      ? 'strong-hire'
      : score >= 0.62 && passRate >= 0.5
        ? 'hire'
        : score >= 0.4
          ? 'lean-no'
          : 'no-hire';
  const topics = new Map<string, { s: number; n: number }>();
  for (const a of answers) {
    for (const t of a.topics) {
      const e = topics.get(t) ?? { s: 0, n: 0 };
      e.s += a.score;
      e.n++;
      topics.set(t, e);
    }
  }
  const seconds = answers.reduce((s, a) => s + a.seconds, 0);
  return {
    score,
    signal,
    passed,
    total: main.length,
    seconds,
    overBy: seconds - format.minutes * 60,
    byTopic: [...topics]
      .map(([topic, e]) => ({ topic, score: e.s / e.n, n: e.n }))
      .sort((a, b) => a.score - b.score),
  };
}

export interface TranscriptEntry {
  prompt: string;
  answer: string;
  score: number;
  followUp?: boolean;
  feedback?: string;
  betterAnswer?: string;
  modelAnswer: string;
}

/** The interview as Markdown, to keep or paste into notes. */
export function transcriptMarkdown(opts: {
  title: string;
  interviewer: string;
  card: Scorecard;
  entries: readonly TranscriptEntry[];
  topicName: (id: string) => string;
}): string {
  const { card } = opts;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const lines = [
    `# ${opts.title}`,
    '',
    `Interviewer: ${opts.interviewer}  `,
    `Result: **${HIRE_SIGNALS[card.signal].label}** (${pct(card.score)}, ${card.passed} of ${card.total} answers passed, ${Math.round(card.seconds / 60)} min)`,
    '',
  ];
  opts.entries.forEach((e, i) => {
    lines.push(
      `## ${e.followUp ? 'Follow-up' : `Question ${opts.entries.slice(0, i + 1).filter((x) => !x.followUp).length}`} (${pct(e.score)})`,
      '',
      e.prompt.trim(),
      '',
      '**Your answer**',
      '',
      e.answer.trim() ? e.answer.trim() : '_(no answer)_',
      '',
    );
    if (e.feedback) lines.push('**Interviewer feedback**', '', e.feedback.trim(), '');
    lines.push('**A strong answer**', '', (e.betterAnswer || e.modelAnswer).trim(), '');
  });
  if (card.byTopic.length) {
    lines.push('## By topic', '');
    for (const t of card.byTopic) lines.push(`- ${opts.topicName(t.topic)}: ${pct(t.score)}`);
  }
  return lines.join('\n');
}
