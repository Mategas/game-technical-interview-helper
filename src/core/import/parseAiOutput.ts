import { parseJsonLenient } from '../ai/json';
import { validatePackLenient, type LenientResult, type Pack } from '../schema/pack';
import { Question } from '../schema/question';
import { applyFileDefaults } from '../content/normalise';

export interface ImportResult extends LenientResult {
  /** The JSON had to be repaired (trailing commas, comments, cut off…). */
  repaired: boolean;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Accepts the shapes AI tools actually produce: the pack itself, a pack wrapped in another key,
 * or a bare array of questions.
 */
function unwrap(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) return { questions: value };
  if (!isObject(value)) return null;
  if (Array.isArray(value.questions)) return value;
  for (const v of Object.values(value)) {
    if (isObject(v) && Array.isArray(v.questions)) return v;
  }
  return value;
}

/** The questions array of an AI answer as raw JSON values (for re-sending the broken ones). */
export function rawQuestionsOf(text: string): unknown[] {
  try {
    const obj = unwrap(parseJsonLenient(text).value);
    return obj && Array.isArray(obj.questions) ? obj.questions : [];
  } catch {
    return [];
  }
}

/** Questions without topics get the pack's first topic; scenario steps inherit from their scenario. */
function fillTopics(obj: Record<string, unknown>): Record<string, unknown> {
  const meta = isObject(obj.meta) ? obj.meta : {};
  const first =
    Array.isArray(meta.topics) && isObject(meta.topics[0]) ? meta.topics[0].id : undefined;
  if (!Array.isArray(obj.questions)) return obj;
  const topic = typeof first === 'string' ? first : 'general';
  return { ...obj, questions: applyFileDefaults({ topic, questions: obj.questions }) };
}

/**
 * Turns pasted or generated AI output into a pack: finds the JSON, repairs it, validates each
 * question and keeps the good ones.
 */
export function parseAiOutput(text: string): ImportResult {
  let parsed: ReturnType<typeof parseJsonLenient>;
  try {
    parsed = parseJsonLenient(text);
  } catch (e) {
    return {
      pack: null,
      rejected: [],
      fatal: [e instanceof Error ? e.message : String(e)],
      repaired: false,
    };
  }
  const { value, repaired } = parsed;
  const obj = unwrap(value);
  if (!obj) {
    return {
      pack: null,
      rejected: [],
      fatal: ['Expected a JSON object with "meta" and "questions".'],
      repaired,
    };
  }
  return { ...validatePackLenient(fillTopics(obj)), repaired };
}

/**
 * A prompt asking the AI to fix only the questions that were rejected, so the player doesn't pay
 * for (or wait for) the whole pack again.
 */
export function fixUpPrompt(result: ImportResult, originalJson?: string): string {
  const problems = result.rejected
    .filter((r) => r.index >= 0)
    .map(
      (r) =>
        `- questions[${r.index}]${r.id ? ` (id "${r.id}")` : ''}:\n${r.errors.map((e) => `    - ${e}`).join('\n')}`,
    )
    .join('\n');
  const fatal = result.fatal.map((f) => `- ${f}`).join('\n');
  return [
    'Some of the interview questions you generated did not pass validation.',
    fatal && `Problems with the whole answer:\n${fatal}`,
    problems && `Problems per question:\n${problems}`,
    'Fix these questions and reply with ONLY a JSON object of the form {"questions": [ ...the corrected questions... ]}.',
    'Keep the same ids. Do not include the questions that were already valid. No prose, no code fences.',
    originalJson ? `For reference, this was your previous output:\n${originalJson}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Adds corrected questions from a fix-up answer to a pack, skipping ids it already has. */
export function mergeFixes(
  pack: Pack,
  fixText: string,
): { pack: Pack; added: number; result: ImportResult } {
  const result = parseAiOutput(fixText);
  const have = new Set(pack.questions.map((q) => q.id));
  const extra = (result.pack?.questions ?? []).filter(
    (q) => !have.has(q.id) && Question.safeParse(q).success,
  );
  const topics = [...pack.meta.topics];
  for (const q of extra) {
    for (const t of q.topics) {
      if (!topics.some((x) => x.id === t)) {
        topics.push(result.pack?.meta.topics.find((x) => x.id === t) ?? { id: t, name: t });
      }
    }
  }
  return {
    pack: { ...pack, meta: { ...pack.meta, topics }, questions: [...pack.questions, ...extra] },
    added: extra.length,
    result,
  };
}
