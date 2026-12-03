import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import { ContentRegistry } from '../../src/core/schema/content';
import type { Question } from '../../src/core/schema/question';
import { normaliseQuestionFile, type RawQuestionFile } from '../../src/core/content/normalise';
import { formatIssues } from '../../src/core/schema/pack';

export const CONTENT_DIR = 'content';

export interface LoadedContent {
  registry: ContentRegistry;
  /** Keyed by the topic of the file the questions live in. */
  questionsByFile: Map<string, Question[]>;
  errors: string[];
}

function readYaml(path: string): unknown {
  return YAML.parse(readFileSync(path, 'utf8'));
}

export function loadContent(dir = CONTENT_DIR): LoadedContent {
  const errors: string[] = [];
  const topicsDoc = readYaml(join(dir, 'topics.yaml')) as Record<string, unknown>;
  const classesDoc = readYaml(join(dir, 'classes.yaml')) as Record<string, unknown>;
  const parsed = ContentRegistry.safeParse({ ...topicsDoc, ...classesDoc });
  if (!parsed.success) {
    throw new Error(
      `Invalid topics.yaml / classes.yaml:\n  ${formatIssues(parsed.error).join('\n  ')}`,
    );
  }
  const registry = parsed.data;

  const questionsByFile = new Map<string, Question[]>();
  const qDir = join(dir, 'questions');
  for (const file of readdirSync(qDir)
    .filter((f) => f.endsWith('.yaml'))
    .sort()) {
    const raw = readYaml(join(qDir, file)) as RawQuestionFile;
    const expectedTopic = file.replace(/\.yaml$/, '');
    if (!raw || raw.topic !== expectedTopic) {
      errors.push(`${file}: "topic" must be "${expectedTopic}" (found "${raw?.topic}")`);
      continue;
    }
    if (!Array.isArray(raw.questions)) {
      errors.push(`${file}: missing "questions" list`);
      continue;
    }
    const { questions, errors: qErrors } = normaliseQuestionFile(raw);
    for (const e of qErrors) {
      errors.push(
        `${file} #${e.index}${e.id ? ` (${e.id})` : ''}:\n    ${e.errors.join('\n    ')}`,
      );
    }
    questionsByFile.set(expectedTopic, questions);
  }
  return { registry, questionsByFile, errors };
}
