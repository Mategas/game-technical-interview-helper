import type { LeafQuestion, Question } from '../schema/question';

function leafSection(q: LeafQuestion, heading: string): string {
  const parts = [`${heading} ${q.prompt.trim()}`];
  if (q.code) parts.push(`\`\`\`${q.code.language}\n${q.code.source.replace(/\n+$/, '')}\n\`\`\``);
  parts.push(`**Say it like this:** ${q.modelAnswer.trim()}`);
  parts.push(`**Key points:**\n${q.rubric.map((r) => `- ${r.point}`).join('\n')}`);
  parts.push(`**Why:** ${q.explanation.trim()}`);
  if (q.references?.length) {
    parts.push(`**Read more:** ${q.references.map((r) => `[${r.title}](${r.url})`).join(' · ')}`);
  }
  return parts.join('\n\n');
}

/** Markdown study notes for missed questions, to paste into a notes app. */
export function studyListMarkdown(
  questions: readonly Question[],
  topicName: (id: string) => string,
): string {
  const out = ['# Interview study list', ''];
  const byTopic = new Map<string, Question[]>();
  for (const q of questions) {
    const t = q.topics[0] ?? 'other';
    byTopic.set(t, [...(byTopic.get(t) ?? []), q]);
  }
  for (const [topic, qs] of byTopic) {
    out.push(`## ${topicName(topic)}`, '');
    for (const q of qs) {
      if (q.type === 'scenario') {
        out.push(`### Scenario: ${q.prompt.trim()}`, '');
        q.steps.forEach((s, i) => out.push(leafSection(s, `#### Step ${i + 1}:`), ''));
      } else {
        out.push(leafSection(q, '###'), '');
      }
    }
  }
  return out.join('\n').trimEnd() + '\n';
}
