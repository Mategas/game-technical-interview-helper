/**
 * Validates content/*.yaml and writes the game's content to public/content/:
 *   index.json            registry + stats + class readiness
 *   topics/<topic>.json   one built-in pack per topic (same format as custom packs)
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadContent } from './lib/content';
import { classReadiness, emptyStats, topicStats } from '../src/core/content/stats';
import type { ContentIndex, TopicStats } from '../src/core/schema/content';
import type { Pack } from '../src/core/schema/pack';

const OUT = 'public/content';

const { registry, questionsByFile, errors } = loadContent();
if (errors.length) {
  console.error(`✗ ${errors.length} content error(s):\n\n${errors.join('\n\n')}\n`);
  console.error('Run `npm run content:lint` for details.');
  process.exit(1);
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, 'topics'), { recursive: true });

const topicIds = new Set(registry.topics.map((t) => t.id));
const stats: Record<string, TopicStats> = {};
for (const topic of registry.topics) stats[topic.id] = emptyStats();

let total = 0;
const topicSources: Record<string, string[]> = {};
for (const [topicId, questions] of questionsByFile) {
  if (!topicIds.has(topicId)) {
    console.error(`✗ content/questions/${topicId}.yaml has no matching topic in topics.yaml`);
    process.exit(1);
  }
  const topic = registry.topics.find((t) => t.id === topicId)!;
  stats[topicId] = topicStats(questions);
  for (const tag of new Set(questions.flatMap((q) => q.topics))) {
    (topicSources[tag] ??= []).push(topicId);
  }
  total += questions.length;
  const pack: Pack = {
    schemaVersion: 1,
    meta: {
      id: `builtin-${topicId}`,
      title: topic.name,
      description: topic.description,
      roles: registry.classes.filter((c) => topicId in c.topics).map((c) => c.id),
      source: 'builtin',
      topics: [{ id: topic.id, name: topic.name, description: topic.description }],
    },
    questions,
  };
  writeFileSync(join(OUT, 'topics', `${topicId}.json`), JSON.stringify(pack));
}

const index: ContentIndex = {
  version: 1,
  generatedAt: new Date().toISOString(),
  ...registry,
  topicStats: stats,
  classReadiness: Object.fromEntries(
    registry.classes.map((c) => [c.id, classReadiness(c, registry, stats)]),
  ),
  topicSources,
  totalQuestions: total,
};
writeFileSync(join(OUT, 'index.json'), JSON.stringify(index));

console.log(
  `✓ content: ${total} questions in ${questionsByFile.size} topic files, ` +
    `${registry.topics.length} topics, ${registry.classes.length} classes → ${OUT}/`,
);
