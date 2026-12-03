import { Question } from '../schema/question';
import { formatIssues } from '../schema/pack';

/**
 * Authoring conveniences for YAML question files:
 * - a file-level `topic` is added to questions that don't list topics
 * - scenario steps inherit topics/difficulty from their scenario when omitted
 */
export interface RawQuestionFile {
  topic: string;
  questions: unknown[];
}

export interface NormaliseResult {
  questions: Question[];
  errors: { id?: string; index: number; errors: string[] }[];
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function applyFileDefaults(file: RawQuestionFile): unknown[] {
  return file.questions.map((q) => {
    if (!isObject(q)) return q;
    const topics = Array.isArray(q.topics) && q.topics.length ? q.topics : [file.topic];
    const out: Record<string, unknown> = { ...q, topics };
    if (q.type === 'scenario' && Array.isArray(q.steps)) {
      out.steps = q.steps.map((s) =>
        isObject(s)
          ? {
              ...s,
              topics: Array.isArray(s.topics) && s.topics.length ? s.topics : topics,
              difficulty: s.difficulty ?? q.difficulty,
            }
          : s,
      );
    }
    return out;
  });
}

export function normaliseQuestionFile(file: RawQuestionFile): NormaliseResult {
  const result: NormaliseResult = { questions: [], errors: [] };
  applyFileDefaults(file).forEach((raw, index) => {
    const parsed = Question.safeParse(raw);
    if (parsed.success) result.questions.push(parsed.data);
    else
      result.errors.push({
        index,
        id: isObject(raw) && typeof raw.id === 'string' ? raw.id : undefined,
        errors: formatIssues(parsed.error),
      });
  });
  return result;
}
