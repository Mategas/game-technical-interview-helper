import { z } from 'zod';

/**
 * The question schema shared by the built-in banks, imported packs and AI-generated packs.
 * Every question carries a `modelAnswer` and a `rubric`, so any question can be played in
 * Written or Spoken mode, not only as multiple choice.
 */

export const SLUG = /^[a-z0-9][a-z0-9-]*$/;

export const TopicId = z.string().regex(SLUG, 'topic ids are lowercase-kebab-case');

/** Accepts numbers too (YAML and LLMs happily emit `2` instead of `"2"`). */
const Text = z.union([z.string(), z.number()]).transform((v) => String(v));
export const Difficulty = z.number().int().min(1).max(5);

export const CodeBlock = z.object({
  language: z.string().default('text'),
  source: z.string().min(1),
});

export const Diagram = z.object({
  /** Mermaid source. Node ids are what `diagram_review.faultyNodes` refers to. */
  mermaid: z.string().min(1),
});

export const DataTable = z.object({
  caption: z.string().optional(),
  columns: z.array(z.string()).min(1),
  rows: z.array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()]))),
});

export const RubricPoint = z.object({
  point: z.string().min(1),
  /** Lowercase words or phrases that suggest the point was covered (keyword self-grading). */
  keywords: z.array(Text).default([]),
});

export const Reference = z.object({
  title: z.string().min(1),
  // Packs can come from anyone: only web links, never javascript: or data: URLs.
  url: z.url({ protocol: /^https?$/, error: 'references must be http(s) links' }),
});

export const ChoiceOption = z.object({
  text: Text.pipe(z.string().min(1)),
  correct: z.boolean().optional(),
});

const common = {
  id: z.string().min(1),
  topics: z.array(TopicId).min(1),
  difficulty: Difficulty,
  /** Markdown. */
  prompt: z.string().min(1),
  /** Used in Written/Spoken modes when `prompt` only makes sense with the options visible. */
  writtenPrompt: z.string().optional(),
  code: CodeBlock.optional(),
  diagram: Diagram.optional(),
  table: DataTable.optional(),
  /** Concise, interview-ready answer ("say it like this"). Markdown. */
  modelAnswer: z.string().min(1),
  rubric: z.array(RubricPoint).min(1),
  /** Why the answer is what it is. Markdown. */
  explanation: z.string().min(1),
  /** Hidden constraint revealed by the "Clarifying Question" spell. */
  clarification: z.string().optional(),
  hints: z.array(z.string()).optional(),
  references: z.array(Reference).optional(),
};

const SingleChoice = z.object({
  ...common,
  type: z.literal('single_choice'),
  options: z.array(ChoiceOption).min(2).max(6),
});

const MultiChoice = z.object({
  ...common,
  type: z.literal('multi_choice'),
  options: z.array(ChoiceOption).min(2).max(8),
});

const TrueFalse = z.object({
  ...common,
  type: z.literal('true_false'),
  answer: z.boolean(),
});

const SpotTheBug = z.object({
  ...common,
  type: z.literal('spot_the_bug'),
  code: CodeBlock,
  /** 1-based line numbers of the faulty line(s). */
  bugLines: z.array(z.number().int().min(1)).min(1),
  fix: z.object({ options: z.array(ChoiceOption).min(2).max(6) }).optional(),
});

const DiagramReview = z.object({
  ...common,
  type: z.literal('diagram_review'),
  diagram: Diagram,
  /** Mermaid node ids the player should click. */
  faultyNodes: z.array(z.string().min(1)).optional(),
  /** Alternative when the fault is an edge or not clickable: choose what is wrong. */
  options: z.array(ChoiceOption).min(2).max(6).optional(),
});

const Ordering = z.object({
  ...common,
  type: z.literal('ordering'),
  /** Written in the correct order; shuffled at runtime. */
  items: z.array(z.string().min(1)).min(3).max(8),
});

const Matching = z.object({
  ...common,
  type: z.literal('matching'),
  pairs: z
    .array(z.object({ left: z.string().min(1), right: z.string().min(1) }))
    .min(3)
    .max(8),
});

const FillBlank = z.object({
  ...common,
  type: z.literal('fill_blank'),
  accepted: z.array(Text.pipe(z.string().min(1))).min(1),
});

const OpenExplain = z.object({
  ...common,
  type: z.literal('open_explain'),
});

const LEAF_SHAPES = [
  SingleChoice,
  MultiChoice,
  TrueFalse,
  SpotTheBug,
  DiagramReview,
  Ordering,
  Matching,
  FillBlank,
  OpenExplain,
] as const;

function countLines(source: string): number {
  return source.replace(/\n+$/, '').split('\n').length;
}

type AnyLeaf = z.infer<(typeof LEAF_SHAPES)[number]>;

/** Rules that JSON Schema can't express; shared by leaf questions and follow-ups. */
function checkLeaf(q: AnyLeaf, ctx: z.RefinementCtx) {
  const issue = (message: string, path: (string | number)[] = []) =>
    ctx.addIssue({ code: 'custom', message, path });

  switch (q.type) {
    case 'single_choice': {
      const n = q.options.filter((o) => o.correct).length;
      if (n !== 1) issue(`single_choice needs exactly 1 correct option (found ${n})`, ['options']);
      break;
    }
    case 'multi_choice': {
      const n = q.options.filter((o) => o.correct).length;
      if (n < 1) issue('multi_choice needs at least 1 correct option', ['options']);
      if (n === q.options.length) issue('multi_choice needs at least 1 wrong option', ['options']);
      break;
    }
    case 'spot_the_bug': {
      const lines = countLines(q.code.source);
      q.bugLines.forEach((l, i) => {
        if (l > lines)
          issue(`bug line ${l} is past the end of the code (${lines} lines)`, ['bugLines', i]);
      });
      if (q.fix) {
        const n = q.fix.options.filter((o) => o.correct).length;
        if (n !== 1) issue(`fix needs exactly 1 correct option (found ${n})`, ['fix', 'options']);
      }
      break;
    }
    case 'diagram_review': {
      const hasNodes = (q.faultyNodes?.length ?? 0) > 0;
      const hasOptions = (q.options?.length ?? 0) > 0;
      if (!hasNodes && !hasOptions) issue('diagram_review needs faultyNodes or options');
      if (hasNodes && !hasOptions && ASKS_FOR_MISSING.test(q.prompt)) {
        issue(
          'diagram_review asks about a missing step, but faultyNodes can only point at steps that are in the diagram; ask about a wrong step, or use options',
          ['prompt'],
        );
      }
      if (hasOptions) {
        const n = q.options!.filter((o) => o.correct).length;
        if (n !== 1)
          issue(`diagram_review options need exactly 1 correct (found ${n})`, ['options']);
      }
      q.faultyNodes?.forEach((node, i) => {
        if (
          !new RegExp(`(^|[^A-Za-z0-9_])${escapeRegExp(node)}([^A-Za-z0-9_]|$)`).test(
            q.diagram.mermaid,
          )
        ) {
          issue(`faulty node "${node}" does not appear in the diagram`, ['faultyNodes', i]);
        }
      });
      break;
    }
    case 'matching': {
      const lefts = new Set(q.pairs.map((p) => p.left));
      const rights = new Set(q.pairs.map((p) => p.right));
      if (lefts.size !== q.pairs.length || rights.size !== q.pairs.length) {
        issue('matching pairs must be unique on both sides', ['pairs']);
      }
      break;
    }
    case 'ordering': {
      if (new Set(q.items).size !== q.items.length)
        issue('ordering items must be unique', ['items']);
      break;
    }
    default:
      break;
  }
}

/** "Which step is missing…", "what's missing", "the missing stage": not answerable by clicking a drawn node. */
const ASKS_FOR_MISSING =
  /\b(missing|omitted|absent)\s+(step|stage|node|box|phase|component|part|piece|link)\b|\b(step|stage|node|box|phase|component|part|piece|link)s?\b[^.?!]{0,40}\b(is|are)\s+(missing|omitted|absent|left out)\b|\bwhat(?:'s| is) missing\b/i;

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** A question that is not a scenario and has no follow-up (used for follow-ups and scenario steps). */
export const LeafQuestion = z
  .discriminatedUnion('type', [...LEAF_SHAPES])
  .superRefine((q, ctx) => checkLeaf(q, ctx));

const withFollowUp = <T extends (typeof LEAF_SHAPES)[number]>(shape: T) =>
  shape.extend({ followUp: LeafQuestion.optional() });

const Scenario = z.object({
  id: z.string().min(1),
  type: z.literal('scenario'),
  topics: z.array(TopicId).min(1),
  difficulty: Difficulty,
  /** Shared context for every step (markdown). */
  prompt: z.string().min(1),
  code: CodeBlock.optional(),
  diagram: Diagram.optional(),
  table: DataTable.optional(),
  steps: z.array(LeafQuestion).min(2).max(6),
  explanation: z.string().optional(),
  references: z.array(Reference).optional(),
});

export const Question = z
  .discriminatedUnion('type', [
    withFollowUp(SingleChoice),
    withFollowUp(MultiChoice),
    withFollowUp(TrueFalse),
    withFollowUp(SpotTheBug),
    withFollowUp(DiagramReview),
    withFollowUp(Ordering),
    withFollowUp(Matching),
    withFollowUp(FillBlank),
    withFollowUp(OpenExplain),
    Scenario,
  ])
  .superRefine((q, ctx) => {
    if (q.type !== 'scenario') checkLeaf(q, ctx);
  });

export type Question = z.infer<typeof Question>;
export type LeafQuestion = z.infer<typeof LeafQuestion>;
export type QuestionType = Question['type'];
export type ChoiceOption = z.infer<typeof ChoiceOption>;
export type RubricPoint = z.infer<typeof RubricPoint>;
export type ScenarioQuestion = Extract<Question, { type: 'scenario' }>;

export const QUESTION_TYPES: readonly QuestionType[] = [
  'single_choice',
  'multi_choice',
  'true_false',
  'spot_the_bug',
  'diagram_review',
  'ordering',
  'matching',
  'fill_blank',
  'open_explain',
  'scenario',
];

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  single_choice: 'Single choice',
  multi_choice: 'Select all that apply',
  true_false: 'True or false',
  spot_the_bug: 'Spot the bug',
  diagram_review: 'Diagram review',
  ordering: 'Put in order',
  matching: 'Match the pairs',
  fill_blank: 'Fill the blank',
  open_explain: 'Explain',
  scenario: 'Scenario',
};
