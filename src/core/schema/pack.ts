import { z } from 'zod';
import { Question, SLUG, TopicId } from './question';

export const SENIORITIES = ['junior', 'mid', 'senior', 'staff'] as const;
export const Seniority = z.enum(SENIORITIES);
export type Seniority = z.infer<typeof Seniority>;

export const PackTopic = z.object({
  id: TopicId,
  name: z.string().min(1),
  description: z.string().optional(),
});

export const PackMeta = z.object({
  id: z.string().regex(SLUG, 'pack ids are lowercase-kebab-case'),
  title: z.string().min(1),
  description: z.string().default(''),
  /** Class ids this pack is aimed at (e.g. "data-engineer"). */
  roles: z.array(z.string()).default([]),
  seniority: Seniority.optional(),
  source: z.enum(['builtin', 'custom', 'ai']).default('custom'),
  topics: z.array(PackTopic).min(1),
  /** Business-domain primer, e.g. for a take-home in an unfamiliar industry. */
  glossary: z
    .array(z.object({ term: z.string().min(1), definition: z.string().min(1) }))
    .optional(),
  /** Custom final boss, e.g. named after the take-home project. */
  boss: z.object({ name: z.string().min(1), flavor: z.string().min(1) }).optional(),
  createdAt: z.string().optional(),
});

export const Pack = z.object({
  schemaVersion: z.literal(1),
  meta: PackMeta,
  questions: z.array(Question).min(1),
});

export type PackTopic = z.infer<typeof PackTopic>;
export type PackMeta = z.infer<typeof PackMeta>;
export type Pack = z.infer<typeof Pack>;

export interface Rejection {
  /** Index in the input `questions` array, or -1 for pack-level problems. */
  index: number;
  id?: string;
  errors: string[];
}

export interface LenientResult {
  pack: Pack | null;
  rejected: Rejection[];
  /** Fatal problems: nothing usable was found. */
  fatal: string[];
}

export function formatIssues(error: z.ZodError): string[] {
  return error.issues.map((i) => {
    const path = i.path.length ? i.path.join('.') : '(root)';
    return `${path}: ${i.message}`;
  });
}

/**
 * Validates a pack but keeps every valid question even if some are broken, which is what we
 * want for AI output: 3 bad questions out of 40 shouldn't throw away the other 37.
 * Topics referenced by questions but missing from meta are added automatically.
 */
export function validatePackLenient(raw: unknown): LenientResult {
  const rejected: Rejection[] = [];
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { pack: null, rejected, fatal: ['Expected a JSON object with "meta" and "questions".'] };
  }
  const obj = raw as Record<string, unknown>;
  const rawQuestions = Array.isArray(obj.questions) ? obj.questions : null;
  if (!rawQuestions) {
    return { pack: null, rejected, fatal: ['Missing "questions" array.'] };
  }

  const questions: Question[] = [];
  const seenIds = new Set<string>();
  rawQuestions.forEach((q, index) => {
    const parsed = Question.safeParse(q);
    const id =
      typeof q === 'object' && q !== null && typeof (q as { id?: unknown }).id === 'string'
        ? (q as { id: string }).id
        : undefined;
    if (!parsed.success) {
      rejected.push({ index, id, errors: formatIssues(parsed.error) });
      return;
    }
    if (seenIds.has(parsed.data.id)) {
      rejected.push({ index, id, errors: [`duplicate question id "${parsed.data.id}"`] });
      return;
    }
    seenIds.add(parsed.data.id);
    questions.push(parsed.data);
  });

  if (questions.length === 0) {
    return { pack: null, rejected, fatal: ['No valid questions were found.'] };
  }

  // Meta: be forgiving, fill in what we can.
  const rawMeta = (typeof obj.meta === 'object' && obj.meta !== null ? obj.meta : {}) as Record<
    string,
    unknown
  >;
  const referencedTopics = [...new Set(questions.flatMap((q) => q.topics))];
  const metaTopics = Array.isArray(rawMeta.topics) ? rawMeta.topics : [];
  const knownTopicIds = new Set(
    metaTopics
      .map((t) => (typeof t === 'object' && t !== null ? (t as { id?: unknown }).id : undefined))
      .filter((id): id is string => typeof id === 'string'),
  );
  const topics = [
    ...metaTopics,
    ...referencedTopics
      .filter((id) => !knownTopicIds.has(id))
      .map((id) => ({ id, name: humanise(id) })),
  ];
  const metaCandidate = {
    ...rawMeta,
    id:
      typeof rawMeta.id === 'string' && SLUG.test(rawMeta.id)
        ? rawMeta.id
        : slugify(String(rawMeta.title ?? 'custom-pack')),
    title:
      typeof rawMeta.title === 'string' && rawMeta.title.trim() ? rawMeta.title : 'Custom pack',
    topics,
  };
  const meta = PackMeta.safeParse(metaCandidate);
  if (!meta.success) {
    rejected.push({ index: -1, errors: formatIssues(meta.error) });
    return { pack: null, rejected, fatal: ['The pack "meta" section is invalid.'] };
  }

  return { pack: { schemaVersion: 1, meta: meta.data, questions }, rejected, fatal: [] };
}

export function slugify(s: string): string {
  const slug = s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || 'pack';
}

export function humanise(id: string): string {
  return id
    .split('-')
    .map((w) => (w.length <= 3 && w !== 'and' ? w.toUpperCase() : w[0]!.toUpperCase() + w.slice(1)))
    .join(' ');
}
