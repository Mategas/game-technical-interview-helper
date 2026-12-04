import type { Seniority } from '../schema/pack';
import { renderProject, type PackedFile } from './projectPacker';

/** What a custom pack is built from. */
export type PackSource =
  | {
      kind: 'project';
      /** Project name, used for the pack title and the boss. */
      title: string;
      /** The assignment brief, if the player pasted it. */
      brief?: string;
      /** Packed files; only `include`d ones are sent. Empty when the player attaches files in their own AI tool. */
      files: PackedFile[];
      /** Extra context: the business domain, what the interviewer focused on… */
      notes?: string;
    }
  | { kind: 'job'; text: string; company?: string }
  | { kind: 'topic'; topic: string; details?: string };

export interface PromptOptions {
  source: PackSource;
  /** e.g. "Data Engineer". */
  role?: string;
  seniority: Seniority;
  count: number;
  /** Built-in topics the AI should reuse when they fit, so packs mix well with the main bank. */
  knownTopics: { id: string; name: string }[];
}

const SENIORITY_TEXT: Record<Seniority, string> = {
  junior: 'junior (0-2 years): mostly difficulty 1-3',
  mid: 'mid-level (2-5 years): mostly difficulty 2-4',
  senior: 'senior (5+ years): mostly difficulty 3-5',
  staff: 'staff/principal: mostly difficulty 4-5, heavy on trade-offs and system design',
};

/**
 * The output format as TypeScript types. Much smaller than the generated JSON Schema (which
 * repeats every question type inside follow-ups and scenario steps) and models read it well.
 * The game validates every question with Zod on import.
 */
export const PACK_FORMAT = `type Pack = {
  schemaVersion: 1;
  meta: {
    id: string;              // kebab-case, e.g. "acme-orders-takehome"
    title: string;
    description: string;     // one or two sentences
    roles: string[];         // e.g. ["data-engineer"]
    seniority?: "junior" | "mid" | "senior" | "staff";
    source: "ai";
    topics: { id: string; name: string; description?: string }[];  // every topic used below
    glossary?: { term: string; definition: string }[];   // business-domain primer
    boss?: { name: string; flavor: string };            // the final interviewer, e.g. named after the project
  };
  questions: Question[];
};

type Question = Leaf & { followUp?: Leaf } | Scenario;

type Scenario = {
  id: string; type: "scenario"; topics: string[]; difficulty: 1|2|3|4|5;
  prompt: string;            // sets the scene (markdown)
  code?: Code; diagram?: Diagram; table?: Table;
  steps: Leaf[];             // 2 to 4 questions answered in order
  explanation?: string;
};

type Leaf = Common & (
  | { type: "single_choice"; options: Option[] }   // 3-5 options, exactly 1 correct
  | { type: "multi_choice"; options: Option[] }    // 3-6 options, at least 1 correct and 1 wrong
  | { type: "true_false"; answer: boolean }
  | { type: "spot_the_bug"; code: Code; bugLines: number[]; fix?: { options: Option[] } }  // bugLines are 1-based within code.source; fix has exactly 1 correct
  | { type: "diagram_review"; diagram: Diagram; faultyNodes?: string[]; options?: Option[] } // faultyNodes are mermaid node ids; or options with exactly 1 correct
  | { type: "ordering"; items: string[] }          // 3-8 items written in the CORRECT order (shuffled in game)
  | { type: "matching"; pairs: { left: string; right: string }[] }  // 3-8 pairs, unique on both sides
  | { type: "fill_blank"; accepted: string[] }     // prompt contains "____"; accepted spellings
  | { type: "open_explain" }                       // answered in the candidate's own words
);

type Common = {
  id: string;                // unique, kebab-case, prefixed with a short pack slug: "acme-007"
  topics: string[];          // topic ids (kebab-case), listed in meta.topics
  difficulty: 1|2|3|4|5;
  prompt: string;            // markdown
  writtenPrompt?: string;    // REQUIRED when prompt refers to the options ("Which of these…"): the same question asked without options
  code?: Code; diagram?: Diagram; table?: Table;
  modelAnswer: string;       // what a strong candidate would SAY: 2-5 sentences, first person, no bullet lists
  rubric: { point: string; keywords: string[] }[];  // 2-5 key points; keywords are 1-4 lowercase words/phrases a good answer would use
  explanation: string;       // why: the reasoning behind the answer
  clarification?: string;    // a constraint the interviewer reveals if the candidate asks a clarifying question
  hints?: string[];
  references?: { title: string; url: string }[];  // only official docs you are sure exist; otherwise omit
};
type Option = { text: string; correct?: boolean };
type Code = { language: string; source: string };   // keep excerpts under 25 lines
type Diagram = { mermaid: string };                  // "flowchart LR" with short node ids: A[Label] --> B[Label]
type Table = { caption?: string; columns: string[]; rows: (string | number | boolean | null)[][] };`;

/** A small, valid pack shown to the model as an example of the format. */
export const EXAMPLE_PACK = {
  schemaVersion: 1,
  meta: {
    id: 'acme-orders-takehome',
    title: 'Acme orders pipeline',
    description: 'Questions about the daily orders ELT take-home.',
    roles: ['data-engineer'],
    seniority: 'mid',
    source: 'ai',
    topics: [
      { id: 'etl-pipelines', name: 'ETL/ELT & Pipelines' },
      { id: 'acme-domain', name: 'Acme retail domain' },
    ],
    glossary: [
      { term: 'GMV', definition: 'Gross merchandise value: total order value before refunds.' },
    ],
    boss: { name: 'The Orders Oracle', flavor: 'Knows every row you dropped.' },
  },
  questions: [
    {
      id: 'acme-001',
      type: 'single_choice',
      topics: ['etl-pipelines'],
      difficulty: 2,
      prompt:
        "Your loader appends each day's orders. Which change makes a re-run of the same day safe?",
      writtenPrompt: 'How would you make a re-run of the same day safe in your loader?',
      options: [
        {
          text: "Overwrite the day's partition (or MERGE on order_id) instead of appending",
          correct: true,
        },
        { text: 'Add a retry decorator to the load function' },
        { text: 'Run the job twice and keep the larger result' },
      ],
      modelAnswer:
        'I would make the load idempotent: overwrite the partition for that date, or MERGE on order_id, so running the same day twice gives the same table instead of duplicates.',
      rubric: [
        { point: 'Idempotent load', keywords: ['idempotent', 'same result', 're-run'] },
        {
          point: 'Partition overwrite or merge on a key',
          keywords: ['overwrite', 'merge', 'upsert', 'partition'],
        },
      ],
      explanation: 'Appending is not idempotent: a retry after a partial failure duplicates rows.',
      followUp: {
        id: 'acme-001-f',
        type: 'open_explain',
        topics: ['etl-pipelines'],
        difficulty: 3,
        prompt: 'And if late orders for that day arrive tomorrow?',
        modelAnswer:
          'I would reprocess a short look-back window, say the last three days, on each run. Because the load overwrites partitions, re-processing is safe.',
        rubric: [
          { point: 'Look-back window', keywords: ['look-back', 'lookback', 'reprocess'] },
          { point: 'Relies on idempotency', keywords: ['idempotent', 'overwrite'] },
        ],
        explanation:
          'Late data is handled by re-processing recent partitions, which is only safe because the load is idempotent.',
      },
    },
    {
      id: 'acme-002',
      type: 'spot_the_bug',
      topics: ['etl-pipelines'],
      difficulty: 3,
      prompt: 'This is your dedup step. Which line is wrong?',
      code: {
        language: 'sql',
        source:
          'SELECT *\nFROM (\n  SELECT o.*, ROW_NUMBER() OVER (\n    PARTITION BY order_id ORDER BY updated_at ASC\n  ) AS rn\n  FROM raw_orders o\n)\nWHERE rn = 1',
      },
      bugLines: [4],
      modelAnswer:
        'Line 4 keeps the oldest version of each order. It should order by updated_at descending to keep the latest.',
      rubric: [
        { point: 'Ordering keeps the oldest row', keywords: ['oldest', 'ascending', 'asc'] },
        { point: 'Use descending to keep the latest', keywords: ['desc', 'descending', 'latest'] },
      ],
      explanation:
        'ROW_NUMBER() = 1 picks the first row in the window order, so the order decides which version survives.',
    },
    {
      id: 'acme-003',
      type: 'open_explain',
      topics: ['acme-domain'],
      difficulty: 2,
      prompt: "Why might GMV in your dashboard not match finance's revenue number?",
      modelAnswer:
        'GMV is total order value before refunds, cancellations and discounts, while finance reports recognised revenue, so they differ by returns, cancelled orders, timing and tax.',
      rubric: [
        {
          point: 'GMV is gross, before refunds and cancellations',
          keywords: ['refund', 'cancel', 'gross'],
        },
        {
          point: 'Revenue recognition and timing differ',
          keywords: ['recognis', 'recogniz', 'timing'],
        },
      ],
      explanation:
        'Interviewers check that you know the business meaning of the metrics your pipeline produces.',
    },
  ],
} as const;

function rules(o: PromptOptions): string {
  const topics = o.knownTopics.map((t) => `${t.id} (${t.name})`).join(', ');
  return `Rules:
- Reply with ONE JSON object matching the Pack type. No prose before or after, no code fences.
- Write exactly ${o.count} questions (a scenario counts as one).
- Pitch them at a ${SENIORITY_TEXT[o.seniority]}.
- Reuse these existing topic ids when they fit: ${topics || '(none)'}. For anything else, create a kebab-case topic id and list it in meta.topics with a name.
- Mix the types: about 25% open_explain, 20% single_choice, 10% multi_choice, 10% spot_the_bug, 10% scenario, and the rest spread over true_false, diagram_review, ordering, matching and fill_blank.
- Only use spot_the_bug and code blocks when the subject really involves code, queries, configuration or formulas. If it does not (a sport, a craft, history…), write no spot_the_bug and no code at all: use those slots for scenario, ordering and single_choice instead. Never invent pseudo-code for a subject that has none.
- In spot_the_bug, every line except bugLines must be correct, and any expected output in a comment must match the fixed code.
- In diagram_review, the fault must be a step that is IN the diagram, pointed at with faultyNodes. Never ask what is missing from a diagram with faultyNodes: the player can only click steps that are drawn. To ask about a missing step, use options instead.
- Refer to diagram steps by their labels, never by node ids: the player sees only the labels.
- Make wrong options plausible and about as long as the right one; don't always make the correct option the longest.
- Every question needs modelAnswer, rubric (2-5 points with lowercase keywords) and explanation.
- In mermaid diagrams use "flowchart LR", short node ids (A, B, C) and labels in square brackets without parentheses or quotes inside.
- Add a followUp to about one question in four: the probing question an interviewer asks next.
- Never include passwords, keys or personal data.`;
}

function task(o: PromptOptions, filesInline: boolean): string {
  const s = o.source;
  const role = o.role ? ` for a ${o.role} role` : '';
  switch (s.kind) {
    case 'project':
      return `The candidate built the take-home project "${s.title}"${role} and must now defend it in a follow-up interview. Write the questions a sharp interviewer would ask about THIS solution, using its actual code, names and design:
- a walkthrough of the architecture and data flow (open_explain, ordering)
- why they made their main design decisions, and the trade-offs (single_choice, open_explain)
- what breaks or changes at 10x and 100x the data or traffic (open_explain, scenario)
- failure modes: retries, idempotency, bad or late input, partial failures (scenario, true_false)
- how they tested it and checked data quality (multi_choice, open_explain)
- 2-4 spot_the_bug questions: take a short real excerpt of THEIR code and inject one realistic bug; bugLines point at the injected bug
- 1 diagram_review: a mermaid flowchart of their architecture with one deliberately wrong part (faultyNodes)
- the business domain: fill meta.glossary with 6-12 domain terms and metrics, and ask 2-4 questions about them, in case the domain is new to the candidate
- "What would you improve with more time?" (open_explain)
Name meta.boss after the project.${s.brief ? `\n\n<assignment_brief>\n${s.brief}\n</assignment_brief>` : ''}${s.notes ? `\n\n<candidate_notes>\n${s.notes}\n</candidate_notes>` : ''}${
        filesInline && s.files.some((f) => f.include)
          ? `\n\n<solution>\n${renderProject(s.files)}\n</solution>`
          : "\n\nThe candidate's solution is attached to this message."
      }`;
    case 'job':
      return `Prepare a candidate for interviews${role}${s.company ? ` at ${s.company}` : ''} based on this job description. Cover the technologies and responsibilities it lists, weighted by how much it emphasises them, plus 2-3 behavioural questions tied to its responsibilities (open_explain, answered with the STAR method). Fill meta.glossary with the domain terms a candidate should know.\n\n<job_description>\n${s.text}\n</job_description>`;
    case 'topic':
      return `Write interview questions${role} about: ${s.topic}. Go from fundamentals to the tricky details interviewers like to probe, with realistic scenarios, and with code only if the subject involves code. The subject may not be technical: then write the questions an expert in it would ask.${s.details ? `\n\n<focus>\n${s.details}\n</focus>` : ''}`;
  }
}

const SYSTEM = `You are an experienced interviewer and teacher. You write practice questions for a quiz game as JSON in the exact format below. Questions must be correct, specific and realistic: for a technical subject, the kind of thing actually asked in interviews; for any other subject, what an expert in it would test someone on.`;

/** For a direct AI call: system prompt and user message. */
export function buildGenerationPrompt(o: PromptOptions): { system: string; prompt: string } {
  return {
    system: `${SYSTEM}\n\n${PACK_FORMAT}\n\nExample of a valid pack (shortened):\n${JSON.stringify(EXAMPLE_PACK)}`,
    prompt: `${task(o, true)}\n\n${rules(o)}`,
  };
}

/**
 * For the copy-paste fallback: one self-contained prompt to paste into any AI chat.
 * With `filesInline` false, the player attaches their solution in that tool instead.
 */
export function buildCopyPrompt(o: PromptOptions, filesInline: boolean): string {
  return `${SYSTEM}\n\n${task(o, filesInline)}\n\n${rules(o)}\n\nThe format, as TypeScript types:\n\n${PACK_FORMAT}\n\nExample of a valid pack (shortened):\n${JSON.stringify(EXAMPLE_PACK, null, 1)}\n\nIf your answer gets long, keep going until the JSON is complete. If you can, return it as a downloadable .json file.`;
}
