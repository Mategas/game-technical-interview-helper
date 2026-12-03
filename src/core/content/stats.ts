import type { ClassDef, ClassReadiness, ContentRegistry, TopicStats } from '../schema/content';
import { EARLY_ACCESS_THRESHOLD } from '../schema/content';
import type { Question } from '../schema/question';

export function emptyStats(): TopicStats {
  return { count: 0, byDifficulty: [0, 0, 0, 0, 0], byType: {} };
}

export function topicStats(questions: Question[]): TopicStats {
  const stats = emptyStats();
  for (const q of questions) {
    stats.count++;
    stats.byDifficulty[q.difficulty - 1]!++;
    stats.byType[q.type] = (stats.byType[q.type] ?? 0) + 1;
  }
  return stats;
}

/** Topics a class draws from: its own plus the core topics. */
export function classTopicIds(
  cls: ClassDef,
  registry: Pick<ContentRegistry, 'coreTopics'>,
): string[] {
  return [...new Set([...Object.keys(cls.topics), ...registry.coreTopics])];
}

export function classReadiness(
  cls: ClassDef,
  registry: Pick<ContentRegistry, 'coreTopics'>,
  stats: Record<string, TopicStats>,
): ClassReadiness {
  const ids = classTopicIds(cls, registry);
  let questionCount = 0;
  const tiers = [0, 0, 0, 0, 0];
  for (const id of ids) {
    const s = stats[id];
    if (!s) continue;
    questionCount += s.count;
    s.byDifficulty.forEach((n, i) => (tiers[i]! += n));
  }
  const allTiersCovered = tiers.every((n) => n > 0);
  return {
    questionCount,
    allTiersCovered,
    earlyAccess: questionCount < EARLY_ACCESS_THRESHOLD || !allTiersCovered,
  };
}
